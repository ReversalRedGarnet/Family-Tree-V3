// @vitest-environment jsdom
//
// Drive sync against a fake Google (src/testing/fakeGoogle.js): the hook, the
// REST calls and the reconciliation are all real; only Google isn't.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { act, cleanup, renderHook } from '@testing-library/react';
import { installFakeGoogle, treeOf } from '../testing/fakeGoogle';

vi.mock('../utils/driveConfig', async () => ({
  ...(await vi.importActual('../utils/driveConfig')),
  isConfigured: () => true,
}));

import { useDriveSync, PUSH_DEBOUNCE_MS, PUSH_RETRY_MAX_MS } from './useDriveSync';

const FLAGS = 'family-tree/drive-sync/v1';
const flags = () => JSON.parse(window.localStorage.getItem(FLAGS));

let google;
beforeEach(() => {
  window.localStorage.clear();
  vi.useFakeTimers();
  google = installFakeGoogle();
});
afterEach(() => {
  cleanup();
  google.uninstall();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// In short steps, because React only starts the next effect between them.
const wait = async (ms) => {
  for (let left = ms; left > 0; left -= 1000) {
    await act(async () => vi.advanceTimersByTimeAsync(Math.min(left, 1000)));
  }
};
const settle = () => wait(PUSH_DEBOUNCE_MS + 100);

// The hook with a board of its own, as App gives it.
function device(tree = treeOf()) {
  const pushToast = vi.fn();
  const { result } = renderHook(() => {
    const [graph, setGraph] = useState(tree);
    return { graph, setGraph, drive: useDriveSync({ ...graph, replaceGraph: setGraph, pushToast }) };
  });
  return {
    pushToast,
    get drive() {
      return result.current.drive;
    },
    names: () => Object.values(result.current.graph.people).map((p) => p.firstName).sort(),
    edit: (next) => act(() => result.current.setGraph(next)),
    signIn: () => act(async () => result.current.drive.signIn()),
    do: (action) => act(async () => action(result.current.drive)),
  };
}

describe('uploads happen only when the tree changed', () => {
  it('uploads once at sign-in, then nothing while nothing changes', async () => {
    const here = device(treeOf('Ann'));
    await here.signIn();
    expect(google.count('upload')).toBe(1);

    await wait(60000);
    expect(google.count('upload')).toBe(1);
    expect(here.drive.status).toBe('signed-in');
  });

  it('uploads an edit once', async () => {
    const here = device(treeOf('Ann'));
    await here.signIn();
    here.edit(treeOf('Ann', 'Bea'));
    await wait(60000);
    expect(google.count('upload')).toBe(2);
    expect(google.names()).toEqual(['Ann', 'Bea']);
  });

  it('a tree just loaded from Drive is not uploaded back', async () => {
    google.saveFromElsewhere(treeOf('Cy'));
    const here = device();
    await here.signIn();
    expect(here.names()).toEqual(['Cy']);
    await wait(60000);
    expect(google.count('upload')).toBe(0);
  });

  it('signing in again with the same tree on both sides uploads nothing and asks nothing', async () => {
    const first = device(treeOf('Ann'));
    await first.signIn();
    cleanup();
    const again = device(treeOf('Ann'));
    await again.signIn();
    await wait(60000);
    expect(google.count('upload')).toBe(1);
    expect(again.drive.status).toBe('signed-in');
  });

  it('an edit made while an upload is on its way is uploaded next', async () => {
    const here = device(treeOf('Ann'));
    await here.signIn();
    here.edit(treeOf('Ann', 'Bea'));
    const release = google.holdNext('upload');
    await settle();
    here.edit(treeOf('Ann', 'Bea', 'Cy'));
    await act(async () => release());
    await settle();
    expect(google.names()).toEqual(['Ann', 'Bea', 'Cy']);
    expect(here.drive.status).toBe('signed-in');
  });

  it('a retry sends the tree as it is now, not as it was when the upload failed', async () => {
    const here = device(treeOf('Ann'));
    await here.signIn();
    here.edit(treeOf('Ann', 'Bea'));
    google.failNext('upload');
    await settle();
    here.edit(treeOf('Ann', 'Cy'));
    const before = google.count('upload');
    await wait(PUSH_RETRY_MAX_MS);
    expect(google.names()).toEqual(['Ann', 'Cy']);
    expect(google.count('upload')).toBe(before + 1);
  });
});

it('an edit undone while its upload waits to retry leaves nothing to do', async () => {
  const ann = treeOf('Ann');
  const here = device(ann);
  await here.signIn();
  here.edit(treeOf('Ann', 'Bea'));
  google.failNext('find');
  await settle();
  expect(here.drive.status).toBe('syncing');
  here.edit(ann);
  await wait(PUSH_RETRY_MAX_MS);
  expect(here.drive.status).toBe('signed-in');
  expect(google.count('upload')).toBe(1);
});

describe("another device's save is never overwritten unasked", () => {
  it('an idle device leaves it alone', async () => {
    const here = device(treeOf('Ann'));
    await here.signIn();
    google.saveFromElsewhere(treeOf('Ann', 'Other'));
    await wait(60000);
    expect(google.names()).toEqual(['Ann', 'Other']);
  });

  it('an edit here asks instead of uploading over it', async () => {
    const here = device(treeOf('Ann'));
    await here.signIn();
    google.saveFromElsewhere(treeOf('Ann', 'Other'));
    const savedAt = google.file.modifiedTime;

    here.edit(treeOf('Ann', 'Mine'));
    await wait(60000);
    expect(google.names()).toEqual(['Ann', 'Other']);
    expect(here.names()).toEqual(['Ann', 'Mine']);
    expect(here.drive.status).toBe('conflict');
    expect(here.drive.conflict).toEqual({ driveSavedAt: savedAt, fileId: google.file.id });
  });

  it('a retry checks again: a save that arrived during the wait is not overwritten', async () => {
    const here = device(treeOf('Ann'));
    await here.signIn();
    here.edit(treeOf('Ann', 'Mine'));
    google.failNext('upload');
    await settle();
    google.saveFromElsewhere(treeOf('Ann', 'Other'));
    await wait(PUSH_RETRY_MAX_MS);
    expect(google.names()).toEqual(['Ann', 'Other']);
    expect(here.drive.status).toBe('conflict');
  });

  it('asks nothing when the other save holds the tree this device already had', async () => {
    const here = device(treeOf('Ann'));
    await here.signIn();
    google.saveFromElsewhere(treeOf('Ann'));
    here.edit(treeOf('Ann', 'Mine'));
    await settle();
    expect(here.drive.status).toBe('signed-in');
    expect(google.names()).toEqual(['Ann', 'Mine']);
  });

  it("an upload that landed but whose answer was lost isn't mistaken for another device", async () => {
    const here = device(treeOf('Ann'));
    await here.signIn();
    here.edit(treeOf('Ann', 'Bea'));
    google.failNext('upload', { lands: true });
    await settle();
    here.edit(treeOf('Ann', 'Bea', 'Cy'));
    await wait(PUSH_RETRY_MAX_MS);
    expect(here.drive.status).toBe('signed-in');
    expect(google.names()).toEqual(['Ann', 'Bea', 'Cy']);
  });

  it('a file this device has never synced with is not overwritten, whatever its date', async () => {
    const here = device(treeOf('Ann'));
    await here.signIn();
    const { modifiedTime } = google.file;
    google.saveFromElsewhere(treeOf('Someone'), 'another-accounts-file');
    google.file.modifiedTime = new Date(Date.parse(modifiedTime) - 86400000).toISOString();
    await here.signIn();
    expect(google.names()).toEqual(['Someone']);
    expect(here.drive.status).toBe('conflict');
  });

  it('puts the tree back if the file on Drive was deleted', async () => {
    const here = device(treeOf('Ann'));
    await here.signIn();
    google.file = null;
    here.edit(treeOf('Ann', 'Bea'));
    await settle();
    expect(google.names()).toEqual(['Ann', 'Bea']);
    expect(flags().fileId).toBe(google.file.id);
  });
});

describe('answering the conflict question', () => {
  const KEPT = 'family-tree/graph/v1/drive';
  const keptNames = () =>
    Object.values(JSON.parse(window.localStorage.getItem(KEPT)).people).map((p) => p.firstName).sort();

  async function inConflict() {
    google.saveFromElsewhere(treeOf('Drive'));
    const here = device(treeOf('Mine'));
    await here.signIn();
    expect(here.drive.status).toBe('conflict');
    return here;
  }

  it('deciding later changes neither side, and uploads nothing until it is decided', async () => {
    const here = await inConflict();
    await here.do((drive) => drive.deferConflict());
    here.edit(treeOf('Mine', 'More'));
    await wait(60000);
    expect(google.count('upload')).toBe(0);
    expect(google.names()).toEqual(['Drive']);
    expect(here.names()).toEqual(['Mine', 'More']);
    expect(here.drive.conflictDeferred).toBe(true);

    await here.do((drive) => drive.reopenConflict());
    expect(here.drive.conflictDeferred).toBe(false);
    await here.do((drive) => drive.resolveConflict('keep-local'));
    expect(google.names()).toEqual(['Mine', 'More']);
    expect(here.drive.status).toBe('signed-in');
  });

  it("keeps Drive's version in this browser before replacing it", async () => {
    const here = await inConflict();
    let keptAtUpload = null;
    const realFetch = globalThis.fetch;
    globalThis.fetch = (url, options) => {
      if (options?.method === 'PATCH') keptAtUpload = window.localStorage.getItem(KEPT);
      return realFetch(url, options);
    };
    await here.do((drive) => drive.resolveConflict('keep-local'));
    globalThis.fetch = realFetch;
    expect(keptAtUpload).not.toBe(null);
    expect(keptNames()).toEqual(['Drive']);
    expect(google.names()).toEqual(['Mine']);
  });

  it('keeps what is on Drive when the answer comes, not when the question did', async () => {
    const here = await inConflict();
    google.saveFromElsewhere(treeOf('Drive', 'Newer'));
    await here.do((drive) => drive.resolveConflict('keep-local'));
    expect(keptNames()).toEqual(['Drive', 'Newer']);
  });

  it("Use Drive's version loads what is there now, and keeps it too, as Undo here would replace it", async () => {
    const here = await inConflict();
    google.saveFromElsewhere(treeOf('Drive', 'Newer'));
    await here.do((drive) => drive.resolveConflict('use-drive'));
    expect(here.names()).toEqual(['Drive', 'Newer']);
    expect(keptNames()).toEqual(['Drive', 'Newer']);
    await wait(60000);
    expect(google.count('upload')).toBe(0);
  });

  it("a file that can't be read is kept word for word", async () => {
    google.saveFromElsewhere('{"people":');
    const here = device(treeOf('Mine'));
    await here.signIn();
    await here.do((drive) => drive.resolveConflict('keep-local'));
    expect(window.localStorage.getItem(KEPT)).toBe('{"people":');
    expect(google.names()).toEqual(['Mine']);
  });

  it("trying again after a lost answer doesn't put this device's own tree in place of the kept one", async () => {
    const here = await inConflict();
    google.failNext('upload', { lands: true });
    await here.do((drive) => drive.resolveConflict('keep-local'));
    expect(here.drive.failedResolution).toMatchObject({ choice: 'keep-local' });
    expect(google.names()).toEqual(['Mine']);
    await here.do((drive) => drive.retryResolveConflict());
    expect(here.drive.status).toBe('signed-in');
    expect(keptNames()).toEqual(['Drive']);
  });

  it("replaces nothing if there's no room to keep Drive's version, until it has been downloaded", async () => {
    const here = await inConflict();
    const real = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function setItem(key, value) {
      if (key === KEPT) throw new DOMException('full', 'QuotaExceededError');
      return real.call(this, key, value);
    });
    await here.do((drive) => drive.resolveConflict('keep-local'));
    expect(google.names()).toEqual(['Drive']);
    expect(here.drive.status).toBe('error');
    expect(here.drive.errorMessage).toMatch(/wasn't replaced/);

    const { label, onClick } = here.pushToast.mock.calls.at(-1)[3];
    expect(label).toBe('Download it');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    act(() => onClick());
    expect(click).toHaveBeenCalledTimes(1);
    await here.do((drive) => drive.retryResolveConflict());
    expect(google.names()).toEqual(['Mine']);
    vi.unstubAllGlobals();
  });

  it('an answer given long after signing in renews the sign-in quietly', async () => {
    const here = await inConflict();
    google.expired.add('token-1');
    await here.do((drive) => drive.resolveConflict('keep-local'));
    expect(google.prompts).toEqual(['consent', '']);
    expect(google.names()).toEqual(['Mine']);
    expect(here.drive.status).toBe('signed-in');
  });
});

describe('signing out stays signed out', () => {
  const signOutDuring = async (here, release) => {
    await here.do((drive) => drive.signOut());
    await act(async () => release());
    await wait(60000);
  };
  const expectSignedOut = (here) => {
    expect(here.drive.status).toBe('signed-out');
    expect(here.drive.errorMessage).toBe(null);
    expect(here.drive.conflict).toBe(null);
    expect(here.drive.canReconnect).toBe(false);
    expect(here.drive.lastSyncedAt).toBe(null);
    expect(flags()).toEqual({ signedIn: false, fileId: null, lastSyncedAt: null });
  };

  it.each([
    ['finishes', {}],
    ['fails', { fail: true }],
  ])('when an upload on its way %s afterwards', async (_, how) => {
    const here = device(treeOf('Ann'));
    await here.signIn();
    here.edit(treeOf('Ann', 'Bea'));
    const release = google.holdNext('upload', how);
    await settle();
    expect(here.drive.status).toBe('syncing');
    const before = google.requests.length;
    await signOutDuring(here, release);
    expectSignedOut(here);
    expect(google.requests.length).toBe(before);
  });

  it('during the check before an upload, which then never starts', async () => {
    const here = device(treeOf('Ann'));
    await here.signIn();
    here.edit(treeOf('Ann', 'Bea'));
    const release = google.holdNext('find');
    await settle();
    await signOutDuring(here, release);
    expectSignedOut(here);
    expect(google.names()).toEqual(['Ann']);
  });

  it("while Drive's tree is downloading, which then isn't loaded", async () => {
    google.saveFromElsewhere(treeOf('Drive'));
    const here = device();
    const release = google.holdNext('download');
    act(() => void here.drive.signIn());
    await wait(100);
    await signOutDuring(here, release);
    expectSignedOut(here);
    expect(here.names()).toEqual([]);
  });

  it.each(['use-drive', 'keep-local'])('while the choice %s is being carried out', async (choice) => {
    google.saveFromElsewhere(treeOf('Drive'));
    const here = device(treeOf('Mine'));
    await here.signIn();
    const release = google.holdNext('download');
    act(() => void here.drive.resolveConflict(choice));
    await wait(100);
    await signOutDuring(here, release);
    expectSignedOut(here);
    expect(here.names()).toEqual(['Mine']);
    expect(google.names()).toEqual(['Drive']);
  });

  it("while Google's window is still open: finishing it there doesn't sign in", async () => {
    const here = device(treeOf('Ann'));
    google.holdSignIn = true;
    act(() => void here.drive.signIn());
    await wait(100);
    await signOutDuring(here, () => google.finishSignIn());
    expectSignedOut(here);
    expect(google.requests).toEqual([]);
    expect(google.revoked).toEqual(['token-1']);
  });

  it("an old upload finishing after signing in again doesn't disturb the new sign-in", async () => {
    const here = device(treeOf('Ann'));
    await here.signIn();
    here.edit(treeOf('Ann', 'Bea'));
    const release = google.holdNext('upload');
    await settle();
    await here.do((drive) => drive.signOut());
    google.saveFromElsewhere(treeOf('Other'));
    await here.signIn();
    expect(here.drive.status).toBe('conflict');
    await act(async () => release());
    expect(here.drive.status).toBe('conflict');
    expect(google.names()).toEqual(['Other']);
  });
});

describe('a file from another version of the app is never replaced', () => {
  const newer = JSON.stringify({ version: 2, people: { z: { fullName: 'Zed' } } });

  it.each(['signIn', 'reconnect'])('%s refuses it, rather than offering Keep this device', async (how) => {
    google.saveFromElsewhere(newer);
    const here = device(treeOf('Mine'));
    await here.do((drive) => drive[how]());
    expect(here.drive.conflict).toBe(null);
    expect(here.drive.status).toBe('error');
    expect(here.drive.errorMessage).toMatch(/different version/);
    expect(google.file.raw).toBe(newer);
  });

  it.each(['keep-local', 'use-drive'])('%s refuses it if it arrived while the question was open', async (choice) => {
    google.saveFromElsewhere(treeOf('Drive'));
    const here = device(treeOf('Mine'));
    await here.signIn();
    google.saveFromElsewhere(newer);
    await here.do((drive) => drive.resolveConflict(choice));
    expect(google.file.raw).toBe(newer);
    expect(here.names()).toEqual(['Mine']);
    expect(here.drive.status).toBe('error');
    expect(here.drive.errorMessage).toMatch(/different version/);
    // Trying the same thing again could only be refused again.
    expect(here.drive.failedResolution).toBe(null);
  });

  it('an edit is not uploaded over it, and it is not tried again and again', async () => {
    const here = device(treeOf('Ann'));
    await here.signIn();
    google.saveFromElsewhere(newer);
    here.edit(treeOf('Ann', 'Bea'));
    await settle();
    expect(here.drive.status).toBe('error');
    expect(here.drive.errorMessage).toMatch(/^The tree on Google Drive was saved by a different version/);
    const before = google.requests.length;
    await wait(60000);
    expect(google.requests.length).toBe(before);
    expect(google.file.raw).toBe(newer);
  });
});
