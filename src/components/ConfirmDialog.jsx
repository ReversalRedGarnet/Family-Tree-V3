import Modal from './Modal';

// Closing the dialog any other way than its buttons (Escape, ×, a click
// outside) runs `onDismiss`. By default that's the same as Cancel. A question
// whose two answers both do something gives a `dismissLabel` too, which adds a
// third button for it and starts focus there.
export default function ConfirmDialog({
  open,
  title,
  message,
  danger,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
  dismissLabel,
  onDismiss = onCancel,
}) {
  return (
    <Modal open={open} title={title} onClose={onDismiss} size="sm">
      <p className="whitespace-pre-wrap text-sm leading-relaxed text-mist">{message}</p>

      <div className="mt-6 flex gap-2">
        <button
          autoFocus={!dismissLabel}
          onClick={onCancel}
          className="flex-1 rounded-xl border border-hairline bg-white px-4 py-2.5 font-medium text-ink transition-colors hover:bg-cyan-wash"
        >
          {cancelLabel}
        </button>
        <button
          onClick={onConfirm}
          className={`flex-1 rounded-xl px-4 py-2.5 font-medium text-white transition-all hover:brightness-110 ${
            danger ? 'bg-rose' : 'bg-cyan-deep'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
      {dismissLabel && (
        <button
          autoFocus
          onClick={onDismiss}
          className="mt-2 w-full rounded-xl px-4 py-2.5 font-medium text-mist transition-colors hover:bg-cyan-wash hover:text-ink"
        >
          {dismissLabel}
        </button>
      )}
    </Modal>
  );
}
