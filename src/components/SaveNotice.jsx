// Shown over the board for as long as changes aren't reaching this browser's
// storage, whether or not the panel is open. The live region is always in the
// page, so screen readers announce the notice when it appears.
//
// `failed`: the last save was refused. `blocked`: autosave is paused on
// purpose, 'old-copy' until the unreadable save has been downloaded, or
// 'other-tab' until this tab is reloaded.
export default function SaveNotice({ failed, blocked, onRetry, onDownloadOldCopy }) {
  let message = null;
  let action = null;
  if (blocked === 'old-copy') {
    message = "Autosave is paused so your old copy isn't overwritten.";
    action = { label: 'Download the old copy', onClick: onDownloadOldCopy };
  } else if (blocked) {
    message = 'Autosave is paused in this tab. Reload it to catch up with your other tab.';
  } else if (failed) {
    message = "This browser won't store the tree. Your latest changes will be lost if you close this tab, unless you use Save a copy in the panel.";
    action = { label: 'Try again', onClick: onRetry };
  }

  return (
    <div
      role="alert"
      className="pointer-events-none absolute inset-x-3 bottom-20 z-10 md:inset-x-auto md:bottom-4 md:left-4 md:max-w-sm"
    >
      {message && (
        <div className="pointer-events-auto flex items-start gap-3 rounded-xl border border-rose bg-white px-4 py-3 text-sm leading-snug text-ink shadow-lift">
          <p className="flex-1">
            <strong className="font-semibold text-rose">Not saved.</strong> {message}
          </p>
          {action && (
            <button
              onClick={action.onClick}
              className="shrink-0 rounded-lg border border-rose px-2 py-0.5 text-xs font-medium text-rose transition-colors hover:bg-rose/10"
            >
              {action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
