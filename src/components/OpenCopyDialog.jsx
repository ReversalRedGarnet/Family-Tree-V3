import { useEffect, useRef } from 'react';
import Modal from './Modal';

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// "Open this copy?", asked whenever opening one would replace a tree.
// `needsDownload`: that tree couldn't be backed up in this browser, so the
// copy can't be opened until the tree has been downloaded.
export default function OpenCopyDialog({ copy, currentPeople, needsDownload, onOpen, onSaveFirst, onCancel }) {
  const saveFirstRef = useRef(null);

  // "Open the copy" has just been disabled under the person's finger;
  // point them at the way forward instead of dropping focus on the page.
  useEffect(() => {
    if (needsDownload) saveFirstRef.current?.focus();
  }, [needsDownload]);

  if (!copy) return null;

  const people = count(Object.keys(copy.people).length, 'person', 'people');
  const links = count(Object.keys(copy.relationships).length, 'link', 'links');
  const here = Object.keys(currentPeople).length;
  const quiet =
    'w-full rounded-xl border border-hairline bg-white px-4 py-2.5 font-medium text-ink transition-colors hover:bg-cyan-wash';

  return (
    <Modal open title="Open this copy?" onClose={onCancel} size="sm">
      <div className="space-y-3 text-sm leading-relaxed text-mist">
        <p>
          It has {people} and {links}
          {here > 0 && `, and replaces the ${count(here, 'person', 'people')} here`}.
        </p>
        {copy.droppedCount > 0 && (
          <p>{count(copy.droppedCount, 'broken record', 'broken records')} in it will be skipped.</p>
        )}
        {here > 0 && !needsDownload && <p>Undo brings this tree back until you close or reload the tab.</p>}
      </div>
      <div role="alert">
        {needsDownload && (
          <p className="mt-3 rounded-xl border border-rose px-3 py-2 text-sm leading-relaxed text-ink">
            This tree couldn&apos;t be backed up in this browser, so it hasn&apos;t been replaced. Save a copy first, then
            open the other one.
          </p>
        )}
      </div>

      <div className="mt-6 space-y-2">
        <button autoFocus onClick={onCancel} className={quiet}>
          Keep this tree
        </button>
        <button ref={saveFirstRef} onClick={onSaveFirst} className={quiet}>
          Save a copy first
        </button>
        <button
          onClick={onOpen}
          disabled={needsDownload}
          className="w-full rounded-xl bg-cyan-deep px-4 py-2.5 font-medium text-white transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Open the copy
        </button>
      </div>
    </Modal>
  );
}
