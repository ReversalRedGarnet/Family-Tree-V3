import { useCallback, useEffect, useRef, useState } from 'react';
import { loadGraph, readRawSave, saveGraph, downloadRawSave } from '../utils/storage';

// Saves the board to this browser after every change, and keeps several open
// tabs from overwriting each other. `tree` is what useFamilyTree returned.
//
// `graphRef` holds the board as it is right now, for code that runs later
// than the render it came from.
export function useAutosave({ tree, pushToast, askConfirm }) {
  const { people, relationships, loadIssue, loadedRaw, replaceGraph } = tree;

  // The save in this browser couldn't be used, so the board started empty.
  // The original is never silently lost: loadGraph() copied it to a backup
  // key, and if even that copy failed, autosave stays paused until the
  // person has downloaded it.
  // Why autosave is paused: 'old-copy' (that download hasn't happened yet),
  // 'other-tab' (see takeOtherTabsSave), or null when it isn't.
  const [saveBlocked, setSaveBlocked] = useState(() => (loadIssue && !loadIssue.backupKey ? 'old-copy' : null));
  const [saveFailed, setSaveFailed] = useState(false);
  const downloadOldCopy = useCallback(() => {
    downloadRawSave(loadIssue.raw);
    setSaveBlocked((why) => (why === 'old-copy' ? null : why));
  }, [loadIssue]);
  useEffect(() => {
    if (!loadIssue) return;
    const what =
      loadIssue.status === 'unsupported-version'
        ? 'The tree saved in this browser was made by a different version of this app, so the board starts empty.'
        : "The tree saved in this browser couldn't be read, so the board starts empty.";
    const next = loadIssue.backupKey
      ? ' A copy was kept in this browser — download it to keep it safe.'
      : " Autosave is paused until you download your saved copy, so it isn't overwritten.";
    pushToast(`${what}${next}`, 'warning', 0, {
      label: 'Download it',
      onClick: downloadOldCopy,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persisted to this browser only — no account, no sync elsewhere. Runs on
  // every structural change (add, delete, link, drag-end, etc.), not on
  // every keystroke, since those only touch the open form's local state
  // until Save is pressed. While saving fails, SaveNotice stays on screen
  // until one succeeds.
  //
  // Every tab of this app shares the one save, so nothing is written without
  // first checking that the save is still the one this tab last read or
  // wrote. If another tab has saved since, this tab takes that version when
  // it has nothing unsaved of its own, and asks when it does.
  const initialGraphRef = useRef({ people, relationships });
  const graphRef = useRef(null);
  graphRef.current = { people, relationships };
  const knownRawRef = useRef(loadedRaw); // the save's text, as this tab last saw it
  const savedGraphRef = useRef(initialGraphRef.current); // the board that text stands for
  const askingAboutTabRef = useRef(false);
  const [saveRequest, setSaveRequest] = useState(0); // bumped to save an unchanged board
  const retrySave = useCallback(() => setSaveRequest((n) => n + 1), []);

  const takeOtherTabsSave = useCallback(() => {
    const loaded = loadGraph();
    if (loaded.status === 'empty') return;
    knownRawRef.current = loaded.raw;
    if (loaded.status !== 'ok') {
      // Written by a newer version of the app, most likely. Saving from here
      // would destroy it.
      setSaveBlocked('other-tab');
      pushToast(
        "Another tab saved this tree in a form this one can't read. Saving is paused in this tab — reload it to catch up.",
        'warning',
        0
      );
      return;
    }
    savedGraphRef.current = { people: loaded.people, relationships: loaded.relationships };
    // One undo step, so Undo can always bring back what was here.
    replaceGraph(loaded);
    setSaveBlocked(null);
    setSaveFailed(false);
  }, [replaceGraph, pushToast]);

  // Returns true if another tab has saved since, in which case it has been
  // dealt with (or asked about) and this tab must not save over it.
  const checkOtherTabs = useCallback(() => {
    if (askingAboutTabRef.current) return true;
    const raw = readRawSave();
    if (raw === null || raw === knownRawRef.current) return false;

    const now = graphRef.current;
    const saved = savedGraphRef.current;
    if (now.people === saved.people && now.relationships === saved.relationships) {
      takeOtherTabsSave();
      return true;
    }

    askingAboutTabRef.current = true;
    askConfirm({
      title: 'This tree was changed in another tab',
      message:
        'Another tab saved its own changes, and this tab has changes that version doesn’t. Only one can be kept.\n\nUndo in this tab brings back the one you didn’t pick, until you close or reload it.',
      confirmLabel: "Keep this tab's",
      cancelLabel: "Use the other tab's",
      onConfirm: () => {
        askingAboutTabRef.current = false;
        const mine = graphRef.current;
        const theirs = loadGraph();
        // Theirs goes into the undo history before it's saved over.
        if (theirs.status === 'ok') {
          replaceGraph(theirs);
          replaceGraph(mine);
        }
        knownRawRef.current = readRawSave();
        setSaveBlocked(null);
        retrySave();
      },
      onCancel: () => {
        askingAboutTabRef.current = false;
        takeOtherTabsSave();
      },
    });
    return true;
  }, [askConfirm, replaceGraph, retrySave, takeOtherTabsSave]);

  // `storage` fires in every tab except the one that saved. A tab the browser
  // had put to sleep can miss it, so becoming visible checks as well.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkOtherTabs();
    };
    window.addEventListener('storage', checkOtherTabs);
    window.addEventListener('pageshow', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('storage', checkOtherTabs);
      window.removeEventListener('pageshow', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [checkOtherTabs]);

  useEffect(() => {
    if (saveBlocked) return;
    // After an unusable load, the empty starting board isn't worth writing
    // over the original -- wait for the first real change.
    const untouched =
      people === initialGraphRef.current.people && relationships === initialGraphRef.current.relationships;
    if (loadIssue && untouched) return;
    if (checkOtherTabs()) return;
    // Just picked up from another tab: writing it back would only make that
    // tab pick it up again.
    const saved = savedGraphRef.current;
    if (!untouched && people === saved.people && relationships === saved.relationships) return;
    const ok = saveGraph({ people, relationships });
    if (ok) {
      knownRawRef.current = readRawSave();
      savedGraphRef.current = { people, relationships };
    }
    // An empty board has nothing to lose.
    setSaveFailed(!ok && Object.keys(people).length > 0);
  }, [people, relationships, loadIssue, saveBlocked, saveRequest, checkOtherTabs]);

  return { graphRef, saveBlocked, saveFailed, retrySave, downloadOldCopy };
}
