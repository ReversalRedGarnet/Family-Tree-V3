import { useCallback, useEffect, useRef, useState } from 'react';
import {
  backupReplacedGraph,
  copyFileName,
  deleteBackup,
  downloadRawSave,
  isBackupKey,
  listBackups,
  readBackup,
  readSave,
  serializeCopy,
} from '../utils/storage';

const REFUSALS = {
  unreadable: "That file couldn't be read as a family tree. Nothing was changed.",
  'unsupported-version':
    "That file is from a different version of this app, or isn't a family tree, so it can't be opened. Nothing was changed.",
  empty: 'That file has no people in it. Nothing was changed.',
};

const isEmpty = (graph) => Object.keys(graph.people).length === 0;
const isSame = (a, b) => Boolean(a && b) && a.people === b.people && a.relationships === b.relationships;

// Saving the tree to a file, opening one, and the backups kept in this
// browser. A tree on the board is only ever replaced after the person says
// so, and once it's either backed up here or downloaded.
//
// `graphRef` holds the board as it is right now: another tab can change it
// while a file is being read or the question is open.
export function useTreeCopies({ graphRef, replaceGraph, pushToast, askConfirm, saveBlocked, onRoomFreed }) {
  const [backups, setBackups] = useState(listBackups);
  // The checked tree waiting for an answer to "Open this copy?".
  const [pending, setPending] = useState(null);
  const [backupFailed, setBackupFailed] = useState(false);
  // The exact board the last downloaded copy was made from. Any later change
  // makes that copy out of date, so it no longer counts as a way back.
  const [downloaded, setDownloaded] = useState(null);
  const latestReadRef = useRef(0);

  const refreshBackups = useCallback(() => setBackups(listBackups()), []);

  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === null || isBackupKey(e.key)) refreshBackups();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [refreshBackups]);

  // Pausing autosave can mean an unreadable save was just kept aside.
  useEffect(() => refreshBackups(), [saveBlocked, refreshBackups]);

  const saveCopy = useCallback(() => {
    const graph = graphRef.current;
    downloadRawSave(serializeCopy(graph), copyFileName());
    setDownloaded(graph);
    pushToast('Copy saved to your downloads.', 'success', 3000);
  }, [graphRef, pushToast]);

  const replaceWith = useCallback(
    (copy) => {
      replaceGraph(copy);
      setPending(null);
      const count = Object.keys(copy.people).length;
      const skipped = copy.droppedCount
        ? ` ${copy.droppedCount} broken record${copy.droppedCount === 1 ? ' was' : 's were'} skipped.`
        : '';
      pushToast(
        `Copy opened, with ${count} ${count === 1 ? 'person' : 'people'}.${skipped} Press ⤢ to fit everyone on screen.`,
        copy.droppedCount ? 'warning' : 'success',
        6000
      );
    },
    [replaceGraph, pushToast]
  );

  // Every way of opening a tree comes through here with its raw text, and
  // gets the same checks as the save this browser loads at start-up.
  const consider = useCallback(
    (raw) => {
      const copy = readSave(raw);
      const refusal = copy.status !== 'ok' ? copy.status : isEmpty(copy) ? 'empty' : null;
      if (refusal) {
        pushToast(REFUSALS[refusal], 'error', 8000);
        return;
      }
      if (isEmpty(graphRef.current)) {
        replaceWith(copy);
        return;
      }
      setBackupFailed(false);
      setPending(copy);
    },
    [graphRef, pushToast, replaceWith]
  );

  const openFile = useCallback(
    async (file) => {
      latestReadRef.current += 1;
      const read = latestReadRef.current;
      let raw;
      try {
        raw = await file.text();
      } catch {
        raw = '';
      }
      // A second file picked while the first was still being read wins.
      if (read === latestReadRef.current) consider(raw);
    },
    [consider]
  );

  const openBackup = useCallback(
    (key) => {
      consider(readBackup(key) ?? '');
    },
    [consider]
  );

  const confirmOpen = useCallback(() => {
    if (!pending) return;
    const current = graphRef.current;
    // An empty board must not take the place of a real backup.
    if (!isEmpty(current)) {
      const kept = backupReplacedGraph(current);
      if (!kept && !isSame(downloaded, current)) {
        setBackupFailed(true);
        return;
      }
      if (!kept) {
        pushToast(
          "The tree you replaced couldn't be kept in this browser, so your downloaded copy is the only one.",
          'warning',
          8000
        );
      }
    }
    replaceWith(pending);
    refreshBackups();
  }, [pending, graphRef, downloaded, pushToast, replaceWith, refreshBackups]);

  const cancelOpen = useCallback(() => setPending(null), []);

  const downloadBackup = useCallback(
    (backup) => {
      const raw = readBackup(backup.key);
      if (raw === null) {
        refreshBackups(); // deleted in another tab
        return;
      }
      downloadRawSave(raw, backup.replaced ? copyFileName('family-tree-replaced') : undefined);
    },
    [refreshBackups]
  );

  const requestDeleteBackup = useCallback(
    (backup) =>
      askConfirm({
        title: 'Delete this backup?',
        message: `${backup.label} (${backup.detail}) will be removed from this browser. This can't be undone.`,
        danger: true,
        confirmLabel: 'Delete backup',
        cancelLabel: 'Keep it',
        onConfirm: () => {
          const ok = deleteBackup(backup.key);
          refreshBackups();
          if (ok) onRoomFreed();
          else pushToast("That backup couldn't be deleted.", 'error');
        },
      }),
    [askConfirm, onRoomFreed, pushToast, refreshBackups]
  );

  return {
    backups,
    pending,
    saveCopy,
    openFile,
    openBackup,
    confirmOpen,
    cancelOpen,
    downloadBackup,
    requestDeleteBackup,
    // True until a copy of the board as it is now has been downloaded.
    needsDownload: backupFailed && !isEmpty(graphRef.current) && !isSame(downloaded, graphRef.current),
  };
}
