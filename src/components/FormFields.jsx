import { useId } from 'react';
import { SIBLING_TYPES } from '../utils/constants';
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

// "Other" opens the list of the remaining sibling types.
const SIBLING_CHOICES = [
  { id: 'full', label: 'Fully biological' },
  { id: 'other', label: 'Other' },
];

// What kind of siblings two people are. `suggested` is what choosing Other
// starts on, when the board implies something other than full.
export function SiblingTypeField({ label, hint, value, onChange, suggested }) {
  const labelId = useId();
  const choice = value === 'full' ? 'full' : 'other';
  const choose = (next) => {
    if (next === 'full') onChange('full');
    // Already on Other: keep the kind picked in the list.
    else if (value === 'full') onChange(suggested && suggested !== 'full' ? suggested : 'half');
  };

  return (
    <div className="space-y-2">
      <Label hint={hint}>
        <span id={labelId}>{label}</span>
      </Label>
      <RadioGroup
        className="flex gap-2"
        aria-labelledby={labelId}
        options={SIBLING_CHOICES}
        value={choice}
        onChange={choose}
      >
        {(option, radioProps) => (
          <button
            key={option.id}
            {...radioProps}
            className={`flex-1 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors ${
              choice === option.id
                ? 'border-cyan bg-cyan-wash text-cyan-deep'
                : 'border-hairline bg-white text-ink hover:border-cyan-soft'
            }`}
          >
            {option.label}
          </button>
        )}
      </RadioGroup>

      {value !== 'full' && (
        <select
          aria-label="Kind of siblings"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={FIELD}
        >
          {SIBLING_TYPES.filter((t) => t.id !== 'full').map((t) => (
            <option key={t.id} value={t.id}>{t.label}</option>
          ))}
        </select>
      )}
    </div>
  );
}

// Who the other parent of a new child is. `value` is a partner's id, or null
// for "Not recorded". One option to a row, tall enough to tap.
export function OtherParentField({ options, value, onChange, note }) {
  const id = useId();
  const choices = [...options, { id: null, label: 'Not recorded' }];
  return (
    <div>
      <Label>
        <span id={`${id}-label`}>Who is the other parent?</span>
      </Label>
      <RadioGroup
        className="space-y-2"
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-note`}
        options={choices}
        value={value}
        onChange={onChange}
      >
        {(option, radioProps) => (
          <button
            key={option.id ?? 'none'}
            {...radioProps}
            className={`block min-h-11 w-full break-words rounded-xl border px-3 py-2.5 text-left text-sm font-medium transition-colors ${
              value === option.id
                ? 'border-cyan bg-cyan-wash text-cyan-deep'
                : 'border-hairline bg-white text-ink hover:border-cyan-soft'
            }`}
          >
            {option.label}
          </button>
        )}
      </RadioGroup>
      <p id={`${id}-note`} className="mt-2 text-xs leading-snug text-mist">
        {note}
      </p>
    </div>
  );
}

// Years only. Strips anything that isn't a digit so the field can't hold
// something the tree won't be able to read back.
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

// The "Approximate" box under a year. `name` is what a screen reader says,
// since a form can have more than one. With no year there's nothing to mark,
// but the choice is kept for when the year is typed again.
export function ApproxBox({ name, year, checked, onChange }) {
  const blank = !year;
  return (
    <label className={`mt-2 flex w-fit items-center gap-2 text-sm ${blank ? 'text-mist' : 'cursor-pointer text-ink'}`}>
      <input
        type="checkbox"
        aria-label={name}
        checked={!blank && Boolean(checked)}
        disabled={blank}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-cyan-deep"
      />
      Approximate
    </label>
  );
}
