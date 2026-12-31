import { InfoDot } from './Tooltip';

// The pieces the dialogs (PersonModal, RelationshipModal, ExportModal) build
// their forms from.

export const FIELD =
  'w-full rounded-xl border border-hairline bg-white px-3 py-2.5 text-sm text-ink transition-colors focus:border-cyan focus:outline-none focus:ring-2 focus:ring-cyan/30';

// Inside a wrapping <label>, pass no htmlFor. A field with a hint must
// instead pass its input's id as htmlFor: the (i) button then sits beside
// a real <label>, not inside one, where it would take the field's name.
export function Label({ children, hint, htmlFor }) {
  return (
    <span className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-mist">
      {htmlFor ? <label htmlFor={htmlFor}>{children}</label> : children}
      {hint && <InfoDot label={hint} />}
      {hint && htmlFor && (
        <span id={`${htmlFor}-hint`} className="sr-only">
          {hint}
        </span>
      )}
    </span>
  );
}

const ARROW_STEP = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

// One choice out of a few, where each option is drawn as a button. Behaves
// like native radio buttons: the group is a single Tab stop, and the arrow
// keys move to the next option (wrapping round) and choose it.
// `children(option, radioProps, index)` draws one option; its button must
// take the radioProps.
export function RadioGroup({ options, value, onChange, children, ...rest }) {
  const tabStop = options.some((option) => option.id === value) ? value : options[0].id;

  const onKeyDown = (e) => {
    const step = ARROW_STEP[e.key];
    if (!step || e.altKey || e.ctrlKey || e.metaKey) return;
    const radios = Array.from(e.currentTarget.querySelectorAll('[role="radio"]'));
    const at = radios.indexOf(e.target);
    if (at === -1) return;
    e.preventDefault();
    const next = (at + step + radios.length) % radios.length;
    radios[next].focus();
    onChange(options[next].id);
  };

  return (
    <div role="radiogroup" onKeyDown={onKeyDown} {...rest}>
      {options.map((option, i) =>
        children(
          option,
          {
            type: 'button',
            role: 'radio',
            'aria-checked': value === option.id,
            tabIndex: option.id === tabStop ? 0 : -1,
            onClick: () => onChange(option.id),
          },
          i
        )
      )}
    </div>
  );
}

// Years only. Strips anything that isn't a digit so the field can't hold
// something the tree won't be able to read back. Approximate dates are
// deliberately not supported (see YEAR_HINT in PersonModal).
export function YearInput({ value, onChange, placeholder, disabled, describedBy, className = FIELD }) {
  return (
    <input
      type="text"
      inputMode="numeric"
      maxLength={4}
      value={value || ''}
      placeholder={placeholder}
      aria-describedby={describedBy}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 4))}
      className={className}
    />
  );
}
