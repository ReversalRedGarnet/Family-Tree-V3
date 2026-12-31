import { useCallback, useEffect, useRef, useState } from 'react';
import { GOOGLE_CLIENT_ID, GOOGLE_DRIVE_SCOPE, isConfigured } from '../utils/driveConfig';
import {
  decideSyncAction,
  findAppDataFile,
  downloadAppDataFile,
  readDriveFile,
  sameTree,
  uploadAppDataFile,
} from '../utils/driveSync';
import { backupDriveCopy, copyFileName, downloadRawSave, hasStorage } from '../utils/storage';

const FLAG_KEY = 'family-tree/drive-sync/v1';
export const PUSH_DEBOUNCE_MS = 2500;
const SCRIPT_WAIT_TIMEOUT_MS = 10000;

// Routine autosync retry: the original debounced push counts as attempt 1;
// up to this many MORE attempts follow a failure before giving up outright
// and surfacing a real error. Backoff doubles each time from a 5s base,
// capped at 80s, so a real outage still gets noticed within roughly two
// minutes rather than being retried forever or given up on after one blip.
// Exported so useDriveSync.test.js can drive fake timers off the real
// values instead of duplicating them as magic numbers that could drift.
export const PUSH_MAX_ATTEMPTS = 5;
export const PUSH_RETRY_BASE_MS = 5000;
export const PUSH_RETRY_MAX_MS = 80000;

// A little randomness on top of the exponential curve so several tabs (or
// several people in the same family, signed in at once) that all start
// failing at the same moment don't all retry in the same lockstep instant.
function pushRetryDelay(attempt) {
  const base = Math.min(PUSH_RETRY_BASE_MS * 2 ** (attempt - 1), PUSH_RETRY_MAX_MS);
  return base + Math.random() * 1000;
}

// What THIS device remembers about its own sync history — never the tree
// itself, just enough to answer decideSyncAction's questions next time:
// was sign-in ever completed here, what Drive file id did we find, and
// what was Drive's own savedAt the last time we successfully pushed or
// pulled.
function readFlags() {
  if (!hasStorage()) return { signedIn: false, fileId: null, lastSyncedAt: null };
  try {
    const raw = window.localStorage.getItem(FLAG_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return {
      signedIn: Boolean(parsed?.signedIn),
      fileId: parsed?.fileId || null,
      lastSyncedAt: parsed?.lastSyncedAt || null,
    };
  } catch {
    return { signedIn: false, fileId: null, lastSyncedAt: null };
  }
}

function writeFlags(flags) {
  if (!hasStorage()) return;
  try {
    window.localStorage.setItem(FLAG_KEY, JSON.stringify(flags));
  } catch {
    // Same rule as the tree's own autosave: a failed write here shouldn't
    // interrupt anything. Worst case, the next sign-in re-asks a question
    // (`ask` instead of a silent `upload`) that a successful write would
    // have skipped.
  }
}

// Google's sign-in script is not in index.html. It's added here, the first
// time a Drive control is actually clicked, so a visit that never touches
// Drive (and every visit while Drive isn't configured) sends nothing to
// Google at all. An ad blocker or a firewalled network can keep it from
// ever arriving, so it's waited for with a timeout, and a failed attempt
// can be retried by clicking again.
export const GOOGLE_IDENTITY_SRC = 'https://accounts.google.com/gsi/client';
let googleIdentityPromise = null;

export function loadGoogleIdentity() {
  if (window.google?.accounts?.oauth2) return Promise.resolve(window.google);
  if (googleIdentityPromise) return googleIdentityPromise;

  googleIdentityPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GOOGLE_IDENTITY_SRC;
    script.async = true;
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      googleIdentityPromise = null;
      reject(new Error('Could not reach Google — check your connection or ad blocker.'));
    };
    const timer = setTimeout(fail, SCRIPT_WAIT_TIMEOUT_MS);
    script.onerror = fail;
    script.onload = () => {
      clearTimeout(timer);
      if (!window.google?.accounts?.oauth2) {
        fail();
        return;
      }
      // Only an in-flight load is shared; once loaded, the window.google
      // check at the top answers every later call.
      googleIdentityPromise = null;
      resolve(window.google);
    };
    document.head.appendChild(script);
  });
  return googleIdentityPromise;
}

// Google reports a sign-in window that was closed, blocked or failed through
// the token client's `error_callback`, never through `callback`. Without
// listening for it, a request just never settled and the status sat on
// "Connecting…" for good. Each client's in-flight request is kept here so
// that callback (set once, in initTokenClient) can reach it.
const pendingTokenErrors = new WeakMap();

// What the person sees for each kind of failure Google reports.
export function signInWindowMessage(err) {
  if (err?.type === 'popup_closed') {
    return 'The Google sign-in window was closed before signing in finished. Sign in again whenever you’re ready.';
  }
  if (err?.type === 'popup_failed_to_open') {
    return 'The Google sign-in window couldn’t open. Allow pop-ups for this site, then sign in again.';
  }
  return `Google sign-in didn’t finish${err?.message ? ` (${err.message})` : ''}. Sign in again to retry.`;
}

function requestToken(tokenClient, prompt) {
  return new Promise((resolve, reject) => {
    tokenClient.callback = (resp) => {
      pendingTokenErrors.delete(tokenClient);
      if (resp?.error) reject(new Error(resp.error_description || resp.error));
      else resolve(resp.access_token);
    };
    pendingTokenErrors.set(tokenClient, (err) => {
      pendingTokenErrors.delete(tokenClient);
      reject(Object.assign(new Error(signInWindowMessage(err)), { signInWindow: err?.type || 'unknown' }));
    });
    tokenClient.requestAccessToken({ prompt });
  });
}

// A file from another version of the app is neither loaded nor replaced: this
// version can't tell what it would be throwing away.
function refuseOtherVersion(file) {
  if (file.status !== 'unsupported-version') return;
  throw Object.assign(
    new Error(
      'The tree on Google Drive was saved by a different version of this app, so it was left untouched. Reload this page to get the newest version, then sign in again.'
    ),
    { otherVersion: true }
  );
}

// A Drive file goes through the same checks as this browser's own save
// before it reaches state -- a bad file there would otherwise crash the
// board on every device that signs in.
function usableTree(file) {
  if (file.status !== 'ok') {
    throw new Error("The tree on Google Drive couldn't be read, so it was left untouched.");
  }
  return file;
}

// What work still under way ends with once the person has signed out. Nothing
// it found or did counts any more, and it isn't an error to show anyone.
const SIGNED_OUT = new Error('Signed out');

function revokeToken(token) {
  if (token) window.google?.accounts?.oauth2?.revoke?.(token, () => {});
}

function emptyGraph(people, relationships) {
  return Object.keys(people || {}).length === 0 && Object.keys(relationships || {}).length === 0;
}

// The single source of truth for whether Drive sync is even switched on:
// the config file still has its placeholder client ID. Everything else in
// this hook assumes `configured` has already been checked by the caller.
export const driveSyncConfigured = isConfigured();

export function useDriveSync({ people, relationships, replaceGraph, pushToast, onDriveCopyKept }) {
  const [status, setStatus] = useState('signed-out'); // signed-out | connecting | signed-in | syncing | conflict | error
  const [errorMessage, setErrorMessage] = useState(null);
  const [conflict, setConflict] = useState(null); // { driveSavedAt, fileId } while a fresh choice is pending -- the confirm dialog (App.jsx) is showing while this is set, unless it's been put off
  // The person closed the question without choosing. `conflict` stays set, so
  // nothing is uploaded; the sidebar offers the question again.
  const [conflictDeferred, setConflictDeferred] = useState(false);
  // Set only when carrying out an ALREADY-MADE conflict choice fails (the
  // network drops between the person answering and the request landing).
  // `conflict` itself is deliberately NOT reused for this: by the time this
  // is set, the dialog it drove has already closed, so a truthy `conflict`
  // would misreport "a decision is still pending" when what actually failed
  // was carrying out a decision already made. Kept separate so a retry can
  // redo that exact choice without re-asking the person to decide again.
  const [failedResolution, setFailedResolution] = useState(null); // { fileId, driveSavedAt, choice }
  const [lastSyncedAt, setLastSyncedAt] = useState(() => readFlags().lastSyncedAt);

  const tokenClientRef = useRef(null);
  const tokenRef = useRef(null);
  // Goes up by one at every sign-in and sign-out. Every wait on Google goes
  // through `inSession`, which ends the work there and then if that happened
  // meanwhile: an upload finishing after "Sign out" used to sign the person
  // back in.
  const sessionRef = useRef(0);
  const inSession = useCallback(async (promise) => {
    const session = sessionRef.current;
    const check = () => {
      if (session !== sessionRef.current) throw SIGNED_OUT;
    };
    try {
      const result = await promise;
      check();
      return result;
    } catch (err) {
      check();
      throw err;
    }
  }, []);
  // The tree as Drive last had it from this tab's point of view -- uploaded
  // from here, or taken in from there -- with the file's id and Drive's own
  // time for it. `graph` is null until a handshake has settled.
  const syncedRef = useRef({ fileId: null, savedAt: null, graph: null });
  // An upload that hasn't been confirmed. It may have reached Drive even
  // though its answer never came back.
  const unconfirmedRef = useRef(null);
  // Drive's version, once the person has downloaded it because there was no
  // room to keep it in this browser.
  const downloadedDriveRef = useRef(null);
  const pushTimerRef = useRef(null);
  // The routine autosync's own retry-with-backoff timer, deliberately kept
  // separate from pushTimerRef (the plain debounce): the effect that owns
  // pushTimerRef re-runs on every people/relationships change and would
  // wrongly cancel a legitimately in-flight retry if the two shared a timer
  // or a cleanup path -- see the effect below for why this one is only ever
  // cleared on unmount or sign-out, never as a side effect of an edit
  // arriving mid-backoff.
  const pushRetryTimerRef = useRef(null);
  // The tree as it is right now. A handshake spends a while waiting on the
  // network, and the person can keep editing meanwhile; every decision in
  // it reads this instead of the values it started with.
  const latestGraphRef = useRef({ people, relationships });
  latestGraphRef.current = { people, relationships };
  // This device signed in before. Sync then resumes with one click on
  // "Reconnect" (no consent screen), never by itself on page load: loading
  // Google's script on load is exactly what this avoids.
  const [canReconnect, setCanReconnect] = useState(() => driveSyncConfigured && readFlags().signedIn);

  const ensureTokenClient = useCallback(async () => {
    if (tokenClientRef.current) return tokenClientRef.current;
    const google = await loadGoogleIdentity();
    const client = google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: GOOGLE_DRIVE_SCOPE,
      callback: () => {}, // replaced per-request by requestToken()
      error_callback: (err) => pendingTokenErrors.get(client)?.(err),
    });
    tokenClientRef.current = client;
    return client;
  }, []);

  const renewToken = useCallback(
    async (prompt) => {
      const client = await inSession(ensureTokenClient());
      const request = requestToken(client, prompt);
      try {
        tokenRef.current = await inSession(request);
      } catch (err) {
        // Google's window was finished after signing out here. Hand the
        // access straight back.
        if (err === SIGNED_OUT) request.then(revokeToken, () => {});
        throw err;
      }
      return tokenRef.current;
    },
    [ensureTokenClient, inSession]
  );

  // This device and Drive now hold the same tree, `graph`.
  const markSynced = useCallback((fileId, savedAt, graph) => {
    syncedRef.current = { fileId, savedAt, graph };
    unconfirmedRef.current = null;
    setLastSyncedAt(savedAt);
    writeFlags({ signedIn: true, fileId, lastSyncedAt: savedAt });
    setConflict(null);
    setFailedResolution(null);
  }, []);

  const upload = useCallback(
    async (token, fileId, graph) => {
      unconfirmedRef.current = graph;
      const saved = await inSession(
        uploadAppDataFile(token, fileId, {
          people: graph.people,
          relationships: graph.relationships,
          savedAt: new Date().toISOString(),
        })
      );
      // Drive's clock (uploads ask for modifiedTime); this device's clock
      // only if Drive somehow leaves it out.
      markSynced(saved.id, saved.modifiedTime || new Date().toISOString(), graph);
    },
    [inSession, markSynced]
  );

  // What Drive holds right now: the file's id and time, and what's in it.
  const readDrive = useCallback(
    async (token) => {
      const remote = await inSession(findAppDataFile(token));
      if (!remote) return { remote: null, file: null };
      const file = readDriveFile(await inSession(downloadAppDataFile(token, remote.id)));
      refuseOtherVersion(file);
      return { remote, file };
    },
    [inSession]
  );

  // Looks at what Drive holds right now and decides what that means for this
  // device's tree: decideSyncAction's answer, refined by what's actually in
  // the file. A newer file is no reason to ask when it holds the same tree
  // ('noop'), or one this device already had before its latest edits
  // ('upload'). `known` is what this device remembers of its last sync.
  const compareWithDrive = useCallback(async (token, known, { signingIn }) => {
    const remote = await inSession(findAppDataFile(token));
    const decide = () =>
      decideSyncAction({
        // Someone who cleared the board while signed in did it on purpose;
        // only at sign-in does an empty board mean "nothing here yet".
        localHasContent:
          !signingIn || !emptyGraph(latestGraphRef.current.people, latestGraphRef.current.relationships),
        driveHasContent: Boolean(remote),
        driveSavedAt: remote?.modifiedTime || null,
        // Another file entirely (another account's, say) says nothing about
        // when this device last synced with this one.
        lastSyncedAt: remote && remote.id === known.fileId ? known.savedAt : null,
      });
    if (!remote || (!signingIn && decide() === 'upload')) {
      return { action: decide(), remote, mine: latestGraphRef.current };
    }

    const file = readDriveFile(await inSession(downloadAppDataFile(token, remote.id)));
    refuseOtherVersion(file);
    // Decided only now: the download took time, and anything added on this
    // device meanwhile is something to lose.
    const mine = latestGraphRef.current;
    let action = decide();
    if (file.status === 'ok' && !file.droppedCount) {
      if (sameTree(file, mine)) action = 'noop';
      else if (action === 'ask' && [syncedRef.current.graph, unconfirmedRef.current].some((g) => sameTree(file, g))) {
        action = 'upload';
      }
    } else if (action === 'upload') {
      action = 'ask';
    }
    return { action, remote, file, mine };
  }, [inSession]);

  const askAbout = useCallback((remote) => {
    // Any earlier failed resolution is stale: this is a new decision to
    // make, not a retry of the last one.
    setFailedResolution(null);
    setConflictDeferred(false);
    setConflict({ driveSavedAt: remote.modifiedTime, fileId: remote.id });
  }, []);

  const deferConflict = useCallback(() => setConflictDeferred(true), []);
  const reopenConflict = useCallback(() => setConflictDeferred(false), []);

  // Runs once a token is in hand: find out what Drive has, decide what that
  // means against what THIS device remembers, and either carry it out
  // quietly or hand the choice to the person. Returns the decided action so
  // callers can settle `status` accurately: landing on 'ask' means a
  // decision is now pending, not that anything failed.
  const runHandshake = useCallback(
    async (token) => {
      const flags = readFlags();
      const known = { fileId: flags.fileId, savedAt: flags.lastSyncedAt };
      const { action, remote, file, mine } = await compareWithDrive(token, known, { signingIn: true });

      if (action === 'noop') {
        markSynced(remote?.id || null, remote?.modifiedTime || null, mine);
      } else if (action === 'download') {
        const tree = usableTree(file);
        const graph = { people: tree.people, relationships: tree.relationships };
        // Silent: nothing on this device to lose, no choice the person
        // actually made, so this must not become an undo step -- see the
        // comment on replaceGraph in useFamilyTree.js.
        replaceGraph(graph, { history: false });
        markSynced(remote.id, remote.modifiedTime, graph);
        pushToast?.('Loaded this tree from your Google Drive.', 'success', 4000);
      } else if (action === 'upload') {
        await upload(token, remote?.id || null, mine);
      } else {
        // Nothing is written on either side until the person answers -- a
        // wrong guess here is exactly the kind of surprise the whole sync
        // design exists to avoid.
        askAbout(remote);
      }
      return action;
    },
    [compareWithDrive, markSynced, upload, askAbout, replaceGraph, pushToast]
  );

  const signIn = useCallback(async () => {
    sessionRef.current += 1;
    setStatus('connecting');
    setErrorMessage(null);
    try {
      const token = await renewToken('consent');
      const action = await runHandshake(token);
      // 'ask' means a decision is now pending, not that the handshake is
      // still in progress — settle on the status that actually reflects
      // that, rather than defaulting to 'signed-in' while a conflict is
      // sitting unresolved.
      setStatus(action === 'ask' ? 'conflict' : 'signed-in');
    } catch (err) {
      if (err === SIGNED_OUT) return;
      setStatus('error');
      setErrorMessage(err?.message || 'Could not sign in to Google Drive.');
    }
  }, [renewToken, runHandshake]);

  // A previously-signed-in device tries a SILENT reauth on mount — no
  // popup, no consent screen — so sync resumes without asking again every
  // time the tab is reopened. This is genuinely less reliable than a
  // server-refreshed token would be (a static site has no server to hold
  // one): a browser blocking third-party storage, or the user revoking
  // access elsewhere, makes it fail, and the only fallback is showing the
  // "Sign in" button again rather than anything that fails loudly.
  // Clicked "Reconnect": the same popup-free reauth that used to run by
  // itself on page load. Only a click starts it, so Google's script is
  // never loaded just because the page opened.
  const reconnect = useCallback(async () => {
    sessionRef.current += 1;
    setStatus('connecting');
    setErrorMessage(null);
    try {
      const token = await renewToken('');
      const action = await runHandshake(token);
      // Same reasoning as signIn() above: 'ask' is a settled state of its
      // own, not "still connecting".
      setStatus(action === 'ask' ? 'conflict' : 'signed-in');
    } catch (err) {
      if (err === SIGNED_OUT) return;
      // A quiet reauth failing is routine (third-party storage blocked,
      // access revoked): offer a full sign-in instead of a scary error.
      // If Google's window was closed or blocked, or Drive's file is from
      // another version of the app, say so next to it.
      setCanReconnect(false);
      if (err?.signInWindow || err?.otherVersion) {
        setStatus('error');
        setErrorMessage(err.message);
      } else {
        setStatus('signed-out');
      }
    }
  }, [renewToken, runHandshake]);

  // Puts Drive's version somewhere safe in this browser. Returns false if it
  // couldn't be, and the person hasn't downloaded it either.
  const keepDriveCopy = useCallback(
    (file) => {
      // An empty tree must not take the place of a real backup. Nor must this
      // device's own tree, which is what Drive holds if an upload landed but
      // its answer was lost.
      const nothingToLose =
        file.status === 'ok' &&
        !file.droppedCount &&
        (emptyGraph(file.people, file.relationships) || sameTree(file, unconfirmedRef.current));
      if (nothingToLose || file.raw === downloadedDriveRef.current) return true;
      if (!backupDriveCopy(file.raw)) return false;
      onDriveCopyKept?.();
      return true;
    },
    [onDriveCopyKept]
  );

  // Runs `work` with the current token. The question can sit unanswered for
  // longer than a token lasts (about an hour), so one that Drive no longer
  // accepts is renewed quietly, once.
  const withToken = useCallback(
    async (work) => {
      try {
        return await work(tokenRef.current);
      } catch (err) {
        if (err?.status !== 401) throw err;
        return work(await renewToken(''));
      }
    },
    [renewToken]
  );

  // The actual work of carrying out a conflict choice, shared by a fresh
  // resolution (resolveConflict, reading from `conflict`) and a retry of one
  // that failed (retryResolveConflict, reading from `failedResolution`) --
  // `target` is deliberately passed in rather than read from `conflict`
  // directly, since a retry runs precisely when `conflict` has already been
  // cleared (see the catch block below).
  //
  // Drive is read again here: the answer can come long after the question,
  // and it's what's there NOW that is about to be loaded or replaced.
  const performResolution = useCallback(
    async (choice, target) => {
      if (!target || !tokenRef.current) return;
      setStatus('syncing');
      try {
        const { remote, file } = await withToken(readDrive);
        if (choice === 'use-drive') {
          if (!remote) throw new Error('There is no tree on Google Drive any more. Sign in again to upload this one.');
          const tree = usableTree(file);
          const graph = { people: tree.people, relationships: tree.relationships };
          // Undo brings this device's tree back, and that then replaces
          // Drive's, so Drive's is kept for this choice as well.
          const kept = keepDriveCopy(file);
          replaceGraph(graph);
          markSynced(remote.id, remote.modifiedTime, graph);
          if (kept) pushToast?.('Loaded the version from Drive.', 'success', 4000);
          else {
            pushToast?.(
              'Loaded the version from Drive. There was no room to keep a backup of it in this browser, so use Save a copy before you undo this.',
              'warning',
              8000
            );
          }
        } else {
          if (remote && !keepDriveCopy(file)) {
            pushToast?.("Drive's version couldn't be kept in this browser. Download it to be able to replace it.", 'warning', 0, {
              label: 'Download it',
              onClick: () => {
                downloadRawSave(file.raw, copyFileName('family-tree-drive'));
                downloadedDriveRef.current = file.raw;
              },
            });
            throw new Error(
              "Drive's version wasn't replaced, because there's no room to keep a copy of it in this browser. Download it first, then try again."
            );
          }
          await withToken((token) => upload(token, remote?.id || null, latestGraphRef.current));
          pushToast?.('Kept this device\u2019s tree and updated Drive to match.', 'success', 4000);
        }
        setStatus('signed-in');
      } catch (err) {
        if (err === SIGNED_OUT) return;
        setStatus('error');
        setErrorMessage(err?.message || 'Could not finish syncing.');
        // The dialog that drove this choice is already closed (App.jsx
        // closes it the moment the person answers, before this even runs),
        // so `conflict` must be cleared here too -- otherwise Sidebar's
        // status panel, which hides itself whenever `conflict` is truthy on
        // the assumption that the dialog is covering the moment, would stay
        // hidden forever with nothing on screen to explain what went wrong
        // or how to recover. What DID fail is remembered instead, so a
        // retry can redo this exact choice without re-asking the person to
        // decide again -- see retryResolveConflict below.
        setConflict(null);
        // Except for a file from another version of the app: that would only
        // be refused again.
        setFailedResolution(err?.otherVersion ? null : { ...target, choice });
      }
    },
    [withToken, readDrive, keepDriveCopy, upload, markSynced, replaceGraph, pushToast]
  );

  const resolveConflict = useCallback(
    (choice) => {
      if (!conflict) return undefined;
      return performResolution(choice, { fileId: conflict.fileId, driveSavedAt: conflict.driveSavedAt });
    },
    [conflict, performResolution]
  );

  // Redoes a conflict resolution that failed partway through, using exactly
  // the choice the person already made (see the comment on `failedResolution`
  // above for why this doesn't re-ask). A transient network blip is the
  // expected cause, so simply repeating the same request is the right first
  // recovery -- Sidebar also offers a plain sign-in alongside this as the
  // fallback for the less common case where retrying keeps failing outright
  // (an actually expired or revoked token, say).
  const retryResolveConflict = useCallback(() => {
    if (!failedResolution) return undefined;
    const { choice, ...target } = failedResolution;
    return performResolution(choice, target);
  }, [failedResolution, performResolution]);

  // One attempt at the routine autosync push, `attempt` counting from 1 --
  // called for the original debounced push AND, recursively, for every
  // automatic retry after a failure, so both go through the exact same
  // token-refresh-then-upload logic rather than two parallel copies of it.
  //
  // TOKEN REFRESH: reactive, triggered by a failure, not a proactive timer
  // keyed off the token's own expiry. Chosen over a proactive refresh
  // because a failure is the one moment this hook actually NEEDS a working
  // token, and it can't tell in advance whether the current one has quietly
  // expired (Google's are typically ~1hr) or the network itself is the
  // problem -- so rather than tracking expiry timestamps and clock drift
  // for a proactive timer, every attempt after the first tries a silent
  // reauth (the same popup-free flow the mount-time reauth uses) before
  // retrying the upload. If the token was the problem, this fixes it on the
  // very next attempt; if it wasn't, the silent reauth is cheap to fail and
  // the upload attempt still runs (and still fails) its own way, still
  // counted and backed off like any other failed attempt.
  const attemptPush = useCallback(
    async (attempt) => {
      let token = tokenRef.current;
      if (!token) return; // signed out mid-flight -- nothing to push with

      // Changed and changed back, or the same tree arriving from another tab.
      if (!unconfirmedRef.current && sameTree(latestGraphRef.current, syncedRef.current.graph)) {
        syncedRef.current.graph = latestGraphRef.current;
        setStatus('signed-in');
        return;
      }

      if (attempt > 1) {
        try {
          token = await renewToken('');
        } catch (err) {
          if (err === SIGNED_OUT) return;
          // Best-effort -- see the TOKEN REFRESH comment above. Falls
          // through to try the upload with whatever token is still on hand.
        }
      }

      setStatus('syncing');
      try {
        // Another device may have saved since this one last looked, so look
        // again before every upload. Drive has no way to make an upload
        // conditional, so a save landing in the moment between the two
        // requests can still be missed.
        const { action, remote, mine } = await compareWithDrive(token, syncedRef.current, { signingIn: false });
        if (action === 'ask') {
          askAbout(remote);
          setStatus('conflict');
          return;
        }
        if (action === 'noop') markSynced(remote.id, remote.modifiedTime, mine);
        else await upload(token, remote?.id || null, mine);
        setStatus('signed-in');
      } catch (err) {
        if (err === SIGNED_OUT) return;
        if (err?.otherVersion) {
          setStatus('error');
          setErrorMessage(err.message);
          return;
        }
        if (attempt >= PUSH_MAX_ATTEMPTS) {
          // UPPER BOUND: give up rather than retry forever. An actually
          // revoked token and a network that's down for longer than the
          // backoff schedule covers look identical from here (a request
          // that keeps failing), and both need a person to notice and act,
          // not an autosync loop quietly hammering the same failing call.
          // Recovery from here is manual -- signing in again both forces a
          // fresh (non-silent) token and re-runs the full handshake, rather
          // than this hook guessing at what else to try.
          setStatus('error');
          setErrorMessage(
            `Couldn't sync to Google Drive after several tries (${
              err?.message || 'connection problem'
            }). Sign in again to retry.`
          );
          return;
        }
        // Not giving up yet -- back off further each time so a real outage
        // doesn't turn into a tight retry loop. `status` stays 'syncing'
        // for the whole chain, including the wait between attempts: it's
        // still an accurate description ("sync is in progress, one way or
        // another"), and it keeps the routine-push effect below from
        // treating this as settled and scheduling a second, competing push.
        pushRetryTimerRef.current = setTimeout(() => {
          attemptPush(attempt + 1);
        }, pushRetryDelay(attempt));
      }
    },
    [renewToken, compareWithDrive, markSynced, upload, askAbout]
  );

  // Cancels a retry that's mid-backoff only on unmount or sign-out (see
  // signOut below) -- NOT as part of the routine-push effect's own cleanup,
  // even though that effect re-runs on every people/relationships change.
  // That effect bails out immediately whenever status isn't 'signed-in'
  // (see below), which is true for the ENTIRE duration of a retry chain, so
  // an edit arriving mid-backoff must not cancel the pending retry it would
  // otherwise never get a chance to reschedule.
  useEffect(() => () => clearTimeout(pushRetryTimerRef.current), []);

  // Routine autosync: once the initial handshake is settled and nothing is
  // waiting on a person's answer, push whenever the tree changes —
  // debounced, since this is a network call on every structural edit
  // otherwise, not a synchronous local write like the localStorage copy.
  //
  // This also runs when an upload finishes (`status` changes back), which is
  // how an edit made during that upload gets its turn. So it must check that
  // there IS something new: without that, every upload set off the next one.
  useEffect(() => {
    if (status !== 'signed-in' || conflict) return undefined;
    const synced = syncedRef.current.graph;
    if (synced?.people === people && synced?.relationships === relationships) return undefined;

    pushTimerRef.current = setTimeout(() => {
      attemptPush(1);
    }, PUSH_DEBOUNCE_MS);

    return () => clearTimeout(pushTimerRef.current);
  }, [people, relationships, status, conflict, attemptPush]);

  const signOut = useCallback(() => {
    sessionRef.current += 1;
    revokeToken(tokenRef.current);
    clearTimeout(pushRetryTimerRef.current);
    tokenRef.current = null;
    syncedRef.current = { fileId: null, savedAt: null, graph: null };
    unconfirmedRef.current = null;
    setConflict(null);
    setFailedResolution(null);
    setErrorMessage(null);
    setLastSyncedAt(null);
    writeFlags({ signedIn: false, fileId: null, lastSyncedAt: null });
    setCanReconnect(false);
    setStatus('signed-out');
  }, []);

  return {
    configured: driveSyncConfigured,
    status,
    errorMessage,
    conflict,
    conflictDeferred,
    deferConflict,
    reopenConflict,
    failedResolution,
    lastSyncedAt,
    canReconnect,
    reconnect,
    signIn,
    signOut,
    resolveConflict,
    retryResolveConflict,
  };
}
