import { useMemo, useRef, useState } from 'react';
import Tooltip from './Tooltip';
import Legend from './Legend';
import { formatName } from '../utils/names';

function Action({ label, detail, onClick, disabled, tone = 'quiet', children, collapsed, tight = false }) {
  const tones = {
    primary: 'bg-cyan-deep text-white hover:bg-ink',
    accent: 'bg-cyan-wash text-cyan-deep hover:bg-cyan-soft/50',
    quiet: 'bg-white text-ink border border-hairline hover:bg-cyan-wash',
    danger: 'bg-white text-rose border border-hairline hover:bg-rose/10',
  };

  return (
    <Tooltip
      label={label}
      detail={detail}
      placement={collapsed ? 'bottom' : 'top'}
      className={collapsed ? '' : 'w-full'}
    >
      <button
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        className={`flex items-center justify-center rounded-xl py-2.5 text-sm font-medium transition-all disabled:cursor-not-allowed disabled:opacity-40 ${
          tones[tone]
        } ${tight ? 'gap-1.5 whitespace-nowrap px-1.5' : 'gap-2 px-3'} ${collapsed ? 'h-10 w-10 p-0' : 'w-full'}`}
      >
        <span aria-hidden="true">{children}</span>
        {!collapsed && <span>{label}</span>}
      </button>
    </Tooltip>
  );
}

function Section({ title, hint, children, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-t border-hairline">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-4 py-3 text-left"
      >
        <span className="tnum text-[11px] font-semibold uppercase tracking-[0.12em] text-mist">{title}</span>
        <span className={`text-mist transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true">
          ⌃
        </span>
      </button>
      {open && (
        <div className="px-4 pb-4">
          {hint && <p className="mb-2.5 text-xs leading-relaxed text-mist">{hint}</p>}
          {children}
        </div>
      )}
    </div>
  );
}

const BACKUP_BUTTON =
  'rounded-lg border border-hairline bg-white px-2 py-1 text-xs font-medium transition-colors hover:bg-cyan-wash';

function Backups({ backups, onOpen, onDownload, onDelete }) {
  return (
    <ul className="space-y-3">
      {backups.map((backup) => {
        const name = backup.label.charAt(0).toLowerCase() + backup.label.slice(1);
        return (
          <li key={backup.key}>
            <p className="text-xs text-ink">
              {backup.label} <span className="text-mist">({backup.detail})</span>
            </p>
            <div className="mt-1 flex gap-1.5">
              {backup.canOpen && (
                <button onClick={() => onOpen(backup)} aria-label={`Open ${name}`} className={`${BACKUP_BUTTON} text-cyan-deep`}>
                  Open
                </button>
              )}
              <button onClick={() => onDownload(backup)} aria-label={`Download ${name}`} className={`${BACKUP_BUTTON} text-ink`}>
                Download
              </button>
              <button onClick={() => onDelete(backup)} aria-label={`Delete ${name}`} className={`${BACKUP_BUTTON} text-rose`}>
                Delete
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function SyncStatus({ drive }) {
  if (!drive.configured) return null;

  const {
    status,
    conflict,
    conflictDeferred,
    reopenConflict,
    failedResolution,
    lastSyncedAt,
    canReconnect,
    reconnect,
    signIn,
    signOut,
    retryResolveConflict,
  } = drive;

  // Relies on useDriveSync always clearing `conflict` before it ever lands
  // on status 'error' -- a failed conflict RESOLUTION (as opposed to a
  // freshly detected one still awaiting a decision) clears `conflict` for
  // exactly this reason, so an error from it still falls through to the
  // branch below instead of being hidden here along with the dialog.
  if (conflict && !conflictDeferred) return null; // the conflict dialog itself covers this moment

  if (conflict) {
    return (
      <div className="mb-3 rounded-xl border border-hairline bg-paper px-3 py-2.5">
        <button
          onClick={reopenConflict}
          className="w-full rounded-lg bg-white px-3 py-2 text-left text-xs font-medium text-cyan-deep transition-colors hover:bg-cyan-wash"
        >
          Choose which tree to keep
        </button>
        <p className="mt-1.5 px-1 text-[11px] leading-snug text-mist">
          Google Drive has a different tree. Drive sync is paused until you choose. Changes are still saved in this
          browser.
        </p>
        <button
          onClick={signOut}
          className="mt-1.5 px-1 text-[11px] font-medium text-mist underline-offset-2 hover:underline"
        >
          Sign out
        </button>
      </div>
    );
  }

  if (status === 'signed-out' || status === 'error') {
    // A failed conflict RESOLUTION gets its own retry: the person already
    // answered "keep this device" or "use Drive's version," and only the
    // request to carry that out failed -- most likely a transient network
    // blip, so retrying redoes that same choice rather than re-asking a
    // question they already answered. A plain sign-in is offered alongside
    // it as the fallback for when retrying the same request keeps failing
    // outright (an actually expired or revoked token, say), which needs a
    // fresh handshake rather than a repeat of a request that's genuinely
    // not going to succeed.
    // A device that was signed in before reconnects with one click and no
    // consent screen. Nothing reaches Google until one of these is clicked.
    const reconnecting = !failedResolution && canReconnect && status === 'signed-out';
    const primaryLabel = failedResolution
      ? 'Try that again'
      : reconnecting
        ? 'Reconnect to Google Drive'
        : 'Sign in with Google to sync across devices';
    const primaryAction = failedResolution ? retryResolveConflict : reconnecting ? reconnect : signIn;

    return (
      <div className="mb-3 rounded-xl border border-hairline bg-paper px-3 py-2.5">
        <button
          onClick={primaryAction}
          className="w-full rounded-lg bg-white px-3 py-2 text-left text-xs font-medium text-cyan-deep transition-colors hover:bg-cyan-wash"
        >
          {primaryLabel}
        </button>
        {reconnecting && (
          <p className="mt-1.5 px-1 text-[11px] leading-snug text-mist">
            Drive sync is paused until you reconnect. Changes are still saved in this browser.
          </p>
        )}
        {status === 'error' && drive.errorMessage && (
          <p className="mt-1.5 px-1 text-[11px] leading-snug text-rose">{drive.errorMessage}</p>
        )}
        {failedResolution && (
          <button
            onClick={signIn}
            className="mt-1.5 px-1 text-[11px] font-medium text-mist underline-offset-2 hover:underline"
          >
            Or sign in again
          </button>
        )}
      </div>
    );
  }

  const label =
    status === 'connecting'
      ? 'Connecting…'
      : status === 'syncing'
        ? 'Syncing…'
        : lastSyncedAt
          ? `Synced to Drive`
          : 'Signed in';

  return (
    <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-hairline bg-paper px-3 py-2">
      <span className="flex items-center gap-1.5 text-xs text-mist">
        <span
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
            status === 'syncing' || status === 'connecting' ? 'bg-cyan animate-pulse' : 'bg-sage'
          }`}
          aria-hidden="true"
        />
        {label}
      </span>
      <button onClick={signOut} className="text-xs font-medium text-mist underline-offset-2 hover:underline">
        Sign out
      </button>
    </div>
  );
}

export default function Sidebar({
  people,
  relationships,
  selectedIds,
  generation,
  warnings = [],
  collapsed,
  isMobile,
  onToggleCollapse,
  onSelect,
  onAddPerson,
  onEditPerson,
  onPersonMenu,
  onLinkSelected,
  onRequestExport,
  onSaveCopy,
  onOpenCopy,
  backups = [],
  onOpenBackup,
  onDownloadBackup,
  onDeleteBackup,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onTidyRows,
  onRequestReset,
  notSaved = false,
  drive,
}) {
  // A tap has no shift key to hold, so a plain click event alone can't
  // tell a touch tap from a mouse click the way Konva's separate onTap
  // does on the canvas. Recorded here on pointerdown (which DOES carry
  // pointerType) and read back in the click handler right after — kept as
  // a ref rather than state since it's write-then-immediately-read,
  // never something a re-render should react to. Keyboard activation
  // (Enter/Space on a focused button) fires no pointerdown at all, so it
  // falls through to whatever this last held — 'mouse' until any pointer
  // has touched the roster, which is the right default: a keyboard user
  // has a real Shift key too.
  const lastPointerTypeRef = useRef('mouse');

  const roster = useMemo(() => {
    const groups = new Map();
    Object.values(people).forEach((person) => {
      const gen = generation?.[person.id] ?? 0;
      if (!groups.has(gen)) groups.set(gen, []);
      groups.get(gen).push(person);
    });
    return [...groups.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([gen, list]) => [gen, list.sort((a, b) => formatName(a).localeCompare(formatName(b)))]);
  }, [people, generation]);

  const personCount = Object.keys(people).length;
  const linkCount = Object.keys(relationships).length;
  const railed = collapsed && !isMobile;

  // Collapsed desktop rail: icons only, every one carrying its tooltip.
  if (railed) {
    return (
      <aside className="flex w-14 shrink-0 flex-col items-center gap-1.5 border-r border-hairline bg-white py-3">
        <Tooltip label="Expand the panel" placement="bottom">
          <button
            onClick={onToggleCollapse}
            aria-label="Expand the panel"
            aria-expanded="false"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-ink transition-colors hover:bg-cyan-wash"
          >
            »
          </button>
        </Tooltip>
        <div className="my-1 h-px w-7 bg-hairline" />
        <Action label="Add person" detail="Drop a new card on the board." onClick={onAddPerson} tone="primary" collapsed>+</Action>
        <Action label="Link two people" detail="Select two, then pick how they're related." onClick={onLinkSelected} tone="accent" collapsed>⇄</Action>
        <Action label="Undo" onClick={onUndo} disabled={!canUndo} collapsed>↶</Action>
        <Action label="Redo" onClick={onRedo} disabled={!canRedo} collapsed>↷</Action>
        <Action label="Tidy the layout" detail="Re-flows every card back into generation rows." onClick={onTidyRows} collapsed>⊞</Action>
        <Action label="Export" detail="Save the board as a PNG or PDF." onClick={onRequestExport} disabled={personCount === 0} tone="accent" collapsed>↓</Action>
        <Action label="Save a copy" detail="Downloads the tree as a file you can open again." onClick={onSaveCopy} disabled={personCount === 0} collapsed>⇩</Action>
        <Action label="Open a copy" detail="Opens a file made with Save a copy." onClick={onOpenCopy} collapsed>⇧</Action>
        <div className="flex-1" />
        <Action label="Clear the board" onClick={onRequestReset} tone="danger" collapsed>⌫</Action>
      </aside>
    );
  }

  return (
    <aside className="thin-scroll flex h-full w-full flex-col overflow-y-auto bg-white sm:w-72 sm:border-r sm:border-hairline">
      <header className="flex items-start justify-between gap-2 px-4 pb-3 pt-4">
        <div>
          <h1 className="font-display text-xl leading-tight text-ink">Family Tree</h1>
          <p className={`mt-0.5 text-xs ${notSaved ? 'font-medium text-rose' : 'text-mist'}`}>
            {notSaved
              ? 'Your latest changes are not being saved in this browser.'
              : drive?.configured && drive.status === 'signed-in'
              ? 'Synced to your Google Drive, and cached in this browser too.'
              : 'Saved automatically in this browser. Save a copy before switching devices.'}
          </p>
        </div>
        <Tooltip label={isMobile ? 'Close the panel' : 'Collapse the panel'} placement="bottom">
          <button
            onClick={onToggleCollapse}
            aria-label={isMobile ? 'Close the panel' : 'Collapse the panel'}
            aria-expanded="true"
            className="-mr-1 rounded-lg px-2 py-1 text-mist transition-colors hover:bg-cyan-wash hover:text-ink"
          >
            {isMobile ? '×' : '«'}
          </button>
        </Tooltip>
      </header>

      <div className="px-4">
        <SyncStatus drive={drive || { configured: false }} />
      </div>

      <div className="space-y-2 px-4 pb-4">
        <Action label="Add person" detail="Drops a new card on the board." onClick={onAddPerson} tone="primary">+</Action>
        <Action
          label="Link two people"
          detail="Select two people, then choose how they're related."
          onClick={onLinkSelected}
          tone="accent"
        >
          ⇄
        </Action>

        <div className="flex gap-2">
          <Action label="Undo" onClick={onUndo} disabled={!canUndo}>↶</Action>
          <Action label="Redo" onClick={onRedo} disabled={!canRedo}>↷</Action>
        </div>

        <Action
          label="Tidy the layout"
          detail="Re-flows every card back into its generation row. Cards you've dragged are released too."
          onClick={onTidyRows}
        >
          ⊞
        </Action>
        <Action label="Export" detail="Save the board as a PNG or PDF." onClick={onRequestExport} disabled={personCount === 0} tone="accent">↓</Action>
        <div className="flex gap-2">
          <Action
            label="Save a copy"
            detail="Downloads everyone, their links and positions as a file you can open again."
            onClick={onSaveCopy}
            disabled={personCount === 0}
            tight
          >
            ⇩
          </Action>
          <Action label="Open a copy" detail="Opens a file made with Save a copy." onClick={onOpenCopy} tight>
            ⇧
          </Action>
        </div>
        <p className="text-[11px] leading-snug text-mist">
          A copy is a plain text file and includes your notes, so anyone who has it can read them.
        </p>
      </div>

      <div className="flex gap-4 border-t border-hairline px-4 py-2.5 tnum text-[11px] text-mist">
        <span>{personCount} people</span>
        <span>{linkCount} links</span>
        <span>{selectedIds.length} selected</span>
      </div>

      <Section
        title={`Everyone (${personCount})`}
        hint={
          personCount === 0
            ? undefined
            : isMobile
              ? 'Tap to select. Tap a second person to add them, then use Link two people.'
              : 'Tap to select. Shift-tap to add a second person, then use Link two people.'
        }
      >
        {personCount === 0 ? (
          <p className="text-xs leading-relaxed text-mist">
            No one here yet. Add a person, then drag one card onto another to link them.
          </p>
        ) : (
          <div className="space-y-3">
            {roster.map(([gen, list]) => (
              <div key={gen}>
                <p className="mb-1 tnum text-[10px] font-semibold uppercase tracking-[0.12em] text-mist">
                  Generation {gen + 1}
                </p>
                <div className="space-y-1">
                  {list.map((person) => (
                    <div
                      key={person.id}
                      className={`flex items-center gap-0.5 rounded-lg transition-colors ${
                        selectedIds.includes(person.id) ? 'bg-cyan-deep text-white' : 'text-ink hover:bg-cyan-wash'
                      }`}
                    >
                      <button
                        onPointerDown={(e) => {
                          lastPointerTypeRef.current = e.pointerType;
                        }}
                        onClick={(e) => {
                          const touchTap =
                            lastPointerTypeRef.current === 'touch' || lastPointerTypeRef.current === 'pen';
                          onSelect(person.id, touchTap || e.shiftKey);
                        }}
                        onDoubleClick={() => onEditPerson(person.id)}
                        title="Tap to select · double-tap to edit · tap a second person to select both"
                        className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-1.5 text-left text-sm"
                      >
                        <span className="flex-1 truncate" title={formatName(person)}>
                          {formatName(person)}
                        </span>
                        {person.living === false && (
                          <span
                            className={`shrink-0 text-[10px] ${
                              selectedIds.includes(person.id) ? 'text-white/90' : 'text-mist'
                            }`}
                          >
                            ✝
                          </span>
                        )}
                      </button>
                      <button
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          onPersonMenu(person.id, rect.right, rect.bottom);
                        }}
                        aria-label={`Actions for ${formatName(person)}`}
                        aria-haspopup="menu"
                        title="Add a parent, child, sibling, or delete"
                        className={`shrink-0 rounded-lg px-2 py-1.5 text-sm transition-colors ${
                          selectedIds.includes(person.id)
                            ? 'text-white/90 hover:bg-white/10 hover:text-white'
                            : 'text-mist hover:bg-cyan-soft/50 hover:text-ink'
                        }`}
                      >
                        ⋯
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="What the lines mean" defaultOpen={false}>
        <Legend />
      </Section>

      {warnings.length > 0 && (
        <Section title={`Worth a look (${warnings.length})`} hint="Nothing here blocks you — just dates and links that look odd.">
          <ul className="space-y-2">
            {warnings.map((w, i) => (
              <li key={`${w.personId}-${i}`}>
                <button
                  onClick={() => onSelect(w.personId)}
                  className="text-left text-xs leading-snug text-mist transition-colors hover:text-ink"
                >
                  <span className="font-medium text-cyan-deep">{w.name}</span> — {w.message}
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {backups.length > 0 && (
        <Section title="Backups in this browser" hint="Kept until you delete them, or clear this site's data.">
          <Backups backups={backups} onOpen={onOpenBackup} onDownload={onDownloadBackup} onDelete={onDeleteBackup} />
        </Section>
      )}

      <div className="mt-auto border-t border-hairline p-4">
        <Action label="Clear the board" detail="Removes everyone. Undo still works." onClick={onRequestReset} tone="danger">
          ⌫
        </Action>
      </div>
    </aside>
  );
}
