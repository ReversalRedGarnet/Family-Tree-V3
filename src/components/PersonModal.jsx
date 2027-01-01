import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import Modal from './Modal';
import Tooltip from './Tooltip';
import {
  GENDERS,
  COLOR_THEMES,
  DEFAULT_GENDER,
  PARTNER_TYPES,
  PARENT_TYPES,
  SIBLING_TYPES,
} from '../utils/constants';
import { formatName } from '../utils/names';
import { ApproxBox, FIELD, Label, OtherParentField, RadioGroup, SiblingTypeField, YearInput } from './FormFields';

// This form's fields also tint their placeholder text.
const field = `${FIELD} placeholder:text-mist`;

// The three zones from the design, each introduced by an eyebrow and split
// by a dotted rule.
function Zone({ eyebrow, first, children }) {
  return (
    <section className={first ? '' : 'mt-5'}>
      {!first && <hr className="zone-rule mb-4" />}
      <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-cyan-deep">
        {eyebrow}
      </p>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

// A pair of choices with "or" between them, as drawn in the design. The
// whole option is the control — no separate radio circle to render or to
// get squeezed by flexbox.
function ChoicePair({ options, value, onChange, name }) {
  return (
    <RadioGroup className="flex items-center gap-2" aria-label={name} options={options} value={value} onChange={onChange}>
      {(option, radioProps, i) => (
        <div key={option.id} className="contents">
          {i > 0 && <span className="shrink-0 text-xs text-mist">or</span>}
          <button
            {...radioProps}
            className={`flex-1 rounded-xl border px-3 py-2.5 text-sm transition-colors ${
              value === option.id
                ? 'border-cyan bg-cyan-wash font-medium text-cyan-deep'
                : 'border-hairline text-ink hover:border-cyan-soft'
            }`}
          >
            {option.label}
          </button>
        </div>
      )}
    </RadioGroup>
  );
}

// Long enough for any real name, short enough that a pasted paragraph
// doesn't become one. The card shows two lines and ends longer names with
// an ellipsis; the sidebar shows the full name on hover.
const NAME_MAX_LENGTH = 80;

const LIVING_OPTIONS = [
  { id: 'alive', label: 'Alive' },
  { id: 'deceased', label: 'Deceased' },
];

function labelFor(rel, otherName) {
  if (rel.kind === 'partner') {
    const type = PARTNER_TYPES.find((t) => t.id === rel.type)?.label || 'Partner';
    const status = rel.status && rel.status !== 'together' ? ` (${rel.status})` : '';
    const years = rel.startDate || rel.endDate ? ` ${rel.startDate || '?'}–${rel.endDate || ''}` : '';
    return `${type}${status}${years} · ${otherName}`;
  }
  if (rel.kind === 'parent') {
    return `${PARENT_TYPES.find((t) => t.id === rel.type)?.label || 'Parent'} · ${otherName}`;
  }
  if (rel.kind === 'sibling') {
    return `${SIBLING_TYPES.find((t) => t.id === rel.type)?.label || 'Sibling'} · ${otherName}`;
  }
  return `${rel.label || 'Other'} · ${otherName}`;
}

const YEAR_HINT = 'Digits only, like 1953. Not sure? Give your best guess and tick Approximate, or leave it blank.';

// What the chosen kind of sibling will do with the one parent on record.
function siblingNote({ name, parentName }, type) {
  if (!parentName) return `${name} has no parents on the board, so this can't be worked out.`;
  if (type === 'step') return `They won't be linked to ${parentName}: step siblings have no parent in common.`;
  if (type === 'adopted') return `They'll be linked to ${parentName} as an adopted child.`;
  return `Only one parent of ${name} is on the board. They'll be linked to ${parentName} as a birth child.`;
}

// What the chosen other parent means for the new child's links.
function otherParentNote({ name, options }, chosenId, partnerGone) {
  const other = options.find((option) => option.id === chosenId);
  if (other) {
    return `They'll be linked to ${name} and ${other.name} as their birth child. If either is a step, adoptive or other kind of parent, click the child's line afterwards to edit that link.`;
  }
  const only = `They'll be linked to ${name} only.`;
  return partnerGone ? `The partner you had chosen is no longer listed for ${name}. ${only}` : only;
}

function formValues(person) {
  return {
    firstName: person?.firstName || '',
    lastName: person?.lastName || '',
    additionalNames: person?.additionalNames || '',
    gender: person?.gender || DEFAULT_GENDER,
    birthYear: person?.birthYear || '',
    birthYearApprox: person?.birthYearApprox === true,
    deathYear: person?.deathYear || '',
    deathYearApprox: person?.deathYearApprox === true,
    living: person?.living !== false,
    occupation: person?.occupation || '',
    notes: person?.notes || '',
    colorTheme: person?.colorTheme || COLOR_THEMES[0].id,
  };
}

export default function PersonModal({
  open,
  mode,
  initialPerson,
  people,
  relationships = {},
  // Set when adding a sibling whose kind the parents on the board don't
  // settle: { name, parentName } of the person they're a sibling of, and of
  // their one recorded parent, if any. The answer goes to onSave.
  siblingOf = null,
  // Set when adding a child: { name, asks, options, preselectedId }. `name`
  // is the parent the form was opened from. `asks` shows the question about
  // the other parent, with `options` as [{ id, name, label }]. The answer, an
  // id or null, goes to onSave.
  childOf = null,
  // Set once the person this parent, child or sibling was to be linked to is
  // off the board: { name, kind }. Nothing can be saved until they're back.
  goneRelative = null,
  onSave,
  onCancel,
  // Closing with unsaved changes, other than by Cancel, asks through this.
  confirmDiscard = (discard) => discard(),
  onRequestDelete,
  onEditRelationship,
  onDeleteRelationship,
}) {
  const [form, setForm] = useState({});
  const [siblingType, setSiblingType] = useState('full');
  const [otherParentId, setOtherParentId] = useState(null);
  const additionalNamesId = useId();
  const yearHintId = useId();
  // What the form was last filled from, to tell the person's own edits
  // apart from changes made to the record while the form is open.
  const filledFromRef = useRef(null);
  const preselectedId = childOf?.preselectedId ?? null;

  useEffect(() => {
    if (!open) {
      filledFromRef.current = null;
      return;
    }
    const next = { id: initialPerson?.id ?? null, values: formValues(initialPerson) };
    const previous = filledFromRef.current;
    filledFromRef.current = next;
    if (!previous || previous.id !== next.id) {
      setForm(next.values);
      setSiblingType('full');
      setOtherParentId(preselectedId);
      return;
    }
    // Same person, changed underneath the open form (editing a link here to
    // "widowed" can mark them as no longer living). Take only the fields
    // that changed on the record; everything typed so far stays.
    setForm((f) => {
      const merged = { ...f };
      Object.keys(next.values).forEach((key) => {
        if (next.values[key] !== previous.values[key]) merged[key] = next.values[key];
      });
      return merged;
    });
  }, [open, initialPerson, preselectedId]);

  // Another tab can take the chosen partner away. That reads as "Not
  // recorded" and never as a different partner; if they come back, so does
  // the answer.
  const partnerGone = otherParentId !== null && !childOf?.options.some((option) => option.id === otherParentId);
  const chosenParentId = partnerGone ? null : otherParentId;

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  const links =
    mode === 'edit' && initialPerson
      ? Object.values(relationships).filter(
          (rel) => rel.a === initialPerson.id || rel.b === initialPerson.id
        )
      : [];

  // Unlinking removes the row that had focus. Focus goes to the row that took
  // its place (the one before, if it was last; the note, if it was the only
  // one) instead of dropping out of the form. The row and not its Unlink
  // button, or holding Enter down would unlink everyone.
  const linksRef = useRef(null);
  const unlinkedRowRef = useRef(null);
  useLayoutEffect(() => {
    const row = unlinkedRowRef.current;
    unlinkedRowRef.current = null;
    if (row === null) return;
    const rows = linksRef.current?.querySelectorAll('[data-link-row]') ?? [];
    rows[Math.min(row, rows.length - 1)]?.focus();
  }, [links.length]);

  const deceased = form.living === false;

  // Escape, the × and a click outside are easy to do by accident.
  const close = () => {
    const start = filledFromRef.current?.values;
    const changed =
      siblingType !== 'full' ||
      (childOf && otherParentId !== preselectedId) ||
      (start && Object.keys(start).some((key) => form[key] !== start[key]));
    if (changed) confirmDiscard(onCancel);
    else onCancel();
  };

  // The year of death is hidden while they're marked alive. Saving drops it,
  // rather than keeping a value nobody can see and then warning about it.
  const save = () => {
    const data = deceased ? form : { ...form, deathYear: '', deathYearApprox: false };
    if (goneRelative) return;
    if (siblingOf) onSave(data, siblingType);
    else if (childOf) onSave(data, chosenParentId);
    else onSave(data);
  };

  return (
    <Modal
      open={open}
      title={mode === 'edit' ? 'Edit person' : 'Add a person'}
      subtitle="Only name, gender and living status are needed — everything else is optional."
      onClose={close}
      onSubmit={save}
      size="md"
    >
      {goneRelative && (
        // Sticky, so it's seen wherever the form is scrolled to.
        <p
          role="alert"
          className="sticky top-0 z-10 mb-4 rounded-xl border border-rose bg-white px-3 py-2.5 text-sm text-rose"
        >
          {goneRelative.name} is no longer on the board, so this {goneRelative.kind} can't be added. What you've typed is
          still here. If {goneRelative.name} was deleted in another tab, press Undo there to bring them back, then add the{' '}
          {goneRelative.kind}.
        </p>
      )}

      {childOf?.asks && !goneRelative && (
        <div className="mb-5 rounded-xl border border-cyan-soft bg-paper p-3.5">
          <OtherParentField
            options={childOf.options}
            value={chosenParentId}
            onChange={setOtherParentId}
            note={otherParentNote(childOf, chosenParentId, partnerGone)}
          />
        </div>
      )}

      {siblingOf && !goneRelative && (
        <div className="mb-5 space-y-2 rounded-xl border border-cyan-soft bg-paper p-3.5">
          <SiblingTypeField
            label={`How is this person related to ${siblingOf.name}?`}
            value={siblingType}
            onChange={setSiblingType}
          />
          <p className="text-xs leading-snug text-mist">{siblingNote(siblingOf, siblingType)}</p>
        </div>
      )}

      <Zone eyebrow="Mandatory" first>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <Label>First name</Label>
            <input
              autoFocus
              type="text"
              value={form.firstName || ''}
              placeholder="Amara"
              maxLength={NAME_MAX_LENGTH}
              onChange={(e) => set('firstName', e.target.value)}
              className={field}
            />
          </label>
          <label className="block">
            <Label>Last name</Label>
            <input
              type="text"
              value={form.lastName || ''}
              placeholder="Okafor"
              maxLength={NAME_MAX_LENGTH}
              onChange={(e) => set('lastName', e.target.value)}
              className={field}
            />
          </label>
        </div>

        <div>
          <Label hint="Sets the card shape: a rectangle for male, a circle for female.">
            Gender
          </Label>
          <ChoicePair
            name="gender"
            options={GENDERS}
            value={form.gender}
            onChange={(id) => set('gender', id)}
          />
        </div>

        <div>
          <Label>Living status</Label>
          <ChoicePair
            name="living"
            options={LIVING_OPTIONS}
            value={deceased ? 'deceased' : 'alive'}
            onChange={(id) => set('living', id === 'alive')}
          />
        </div>
      </Zone>

      <Zone eyebrow="Additional details">
        <div>
          <Label
            htmlFor={additionalNamesId}
            hint="Middle names, a maiden name, a nickname — whatever helps tell them apart."
          >
            Additional names
          </Label>
          <input
            id={additionalNamesId}
            aria-describedby={`${additionalNamesId}-hint`}
            type="text"
            value={form.additionalNames || ''}
            placeholder="Ngozi (née Eze)"
            maxLength={NAME_MAX_LENGTH}
            onChange={(e) => set('additionalNames', e.target.value)}
            className={field}
          />
        </div>

        <div>
          <label className="block">
            <Label>Year of birth</Label>
            <YearInput
              value={form.birthYear}
              onChange={(v) => set('birthYear', v)}
              placeholder="1953"
              describedBy={yearHintId}
              className={field}
            />
          </label>
          <ApproxBox
            name="Birth year is approximate"
            year={form.birthYear}
            checked={form.birthYearApprox}
            onChange={(v) => set('birthYearApprox', v)}
          />
          <p id={yearHintId} className="mt-1 text-xs leading-snug text-mist">
            {YEAR_HINT}
          </p>
        </div>

        <label className="block">
          <Label>Occupation</Label>
          <input
            type="text"
            value={form.occupation || ''}
            placeholder="Baker, teacher, ship's engineer…"
            onChange={(e) => set('occupation', e.target.value)}
            className={field}
          />
        </label>

        <div>
          <Label>Card colour</Label>
          <div className="flex flex-wrap gap-2">
            {COLOR_THEMES.map((c) => (
              <Tooltip key={c.id} label={c.label}>
                <button
                  type="button"
                  onClick={() => set('colorTheme', c.id)}
                  aria-label={c.label}
                  aria-pressed={form.colorTheme === c.id}
                  style={{ backgroundColor: c.hex }}
                  className={`h-8 w-8 rounded-full transition-transform ${
                    form.colorTheme === c.id
                      ? 'ring-2 ring-ink ring-offset-2 ring-offset-white'
                      : 'hover:scale-110'
                  }`}
                />
              </Tooltip>
            ))}
          </div>
        </div>

        <label className="block">
          <Label>Notes</Label>
          <textarea
            rows={3}
            value={form.notes || ''}
            placeholder="Anything worth remembering about them."
            onChange={(e) => set('notes', e.target.value)}
            className={`${field} resize-y`}
          />
        </label>
      </Zone>

      {deceased && (
        <Zone eyebrow="If applicable">
          <div>
            <label className="block">
              <Label>Year of death</Label>
              <YearInput
                value={form.deathYear}
                onChange={(v) => set('deathYear', v)}
                placeholder="2011"
                describedBy={`${yearHintId}-death`}
                className={field}
              />
            </label>
            <ApproxBox
              name="Death year is approximate"
              year={form.deathYear}
              checked={form.deathYearApprox}
              onChange={(v) => set('deathYearApprox', v)}
            />
            <p id={`${yearHintId}-death`} className="mt-1 text-xs leading-snug text-mist">
              {YEAR_HINT}
            </p>
          </div>
        </Zone>
      )}

      {mode === 'edit' && (
        <Zone eyebrow={`Links (${links.length})`}>
          <div ref={linksRef}>
            {links.length === 0 ? (
              <p data-link-row tabIndex={-1} className="text-xs leading-relaxed text-mist">
                Not linked to anyone yet. Drag their card onto someone else's to connect them.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {links.map((rel, row) => {
                  const otherId = rel.a === initialPerson.id ? rel.b : rel.a;
                  const other = people[otherId];
                  const otherName = other ? formatName(other) : 'Someone';
                  const isParentOf = rel.kind === 'parent' && rel.a === initialPerson.id;
                  return (
                    <li
                      key={rel.id}
                      data-link-row
                      tabIndex={-1}
                      className="flex items-center gap-2 rounded-xl bg-paper px-3 py-2 text-xs text-ink"
                    >
                      <span className="min-w-0 flex-1 truncate">
                        {rel.kind === 'parent' && (
                          <span className="text-mist">{isParentOf ? 'Parent of ' : 'Child of '}</span>
                        )}
                        {labelFor(rel, otherName)}
                      </span>
                      {onEditRelationship && (
                        <button
                          type="button"
                          onClick={() => onEditRelationship(rel.id)}
                          aria-label={`Edit link: ${labelFor(rel, otherName)}`}
                          className="shrink-0 rounded-lg px-2 py-1 text-mist transition-colors hover:bg-cyan-wash hover:text-ink"
                        >
                          Edit
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          unlinkedRowRef.current = row;
                          onDeleteRelationship(rel.id);
                        }}
                        aria-label={`Unlink: ${labelFor(rel, otherName)}`}
                        className="shrink-0 rounded-lg px-2 py-1 text-mist transition-colors hover:bg-rose/10 hover:text-rose"
                      >
                        Unlink
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Zone>
      )}

      <div className="mt-6 flex gap-2">
        {mode === 'edit' && onRequestDelete && (
          <button
            type="button"
            onClick={onRequestDelete}
            className="rounded-xl border border-hairline px-4 py-2.5 font-medium text-rose transition-colors hover:bg-rose/10"
          >
            Delete
          </button>
        )}
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 rounded-xl border border-hairline bg-white px-4 py-2.5 font-medium text-ink transition-colors hover:bg-cyan-wash"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={Boolean(goneRelative)}
          className="flex-1 rounded-xl bg-cyan-deep px-4 py-2.5 font-medium text-white transition-colors hover:bg-ink disabled:cursor-not-allowed disabled:opacity-40"
        >
          {mode === 'edit' ? 'Save changes' : 'Add person'}
        </button>
      </div>
    </Modal>
  );
}
