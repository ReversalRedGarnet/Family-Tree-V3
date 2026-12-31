import { useEffect, useId, useMemo, useRef, useState } from 'react';
import Modal from './Modal';
import { inferSiblingType } from '../utils/generations';
import {
  RELATIONSHIP_KINDS,
  PARTNER_TYPES,
  PARTNER_STATUS,
  SIBLING_TYPES,
  PARENT_TYPES,
} from '../utils/constants';
import { nameById } from '../utils/names';
import { FIELD as field, Label, RadioGroup, YearInput } from './FormFields';

// "Year ended" is greyed out while a couple is still together.
const yearField = `${field} disabled:bg-paper disabled:text-mist`;

// "Other" opens the list of the remaining sibling types.
const SIBLING_CHOICES = [
  { id: 'full', label: 'Fully biological' },
  { id: 'other', label: 'Other' },
];

// One dialog for every kind of link. Nothing here is a prerequisite for
// anything else — a sibling link doesn't need parents, a child doesn't need
// a couple.
//
// With `editing` set to an existing relationship, the same form edits that
// link's details instead: its kind and who it connects are fixed (a
// different kind or direction is a different link), everything else starts
// from what's recorded.
export default function RelationshipModal({
  open,
  personA,
  personB,
  people,
  relationships = {},
  presetKind = 'partner',
  editing = null,
  error,
  onConfirm,
  onCancel,
  // Closing with unsaved changes, other than by Cancel, asks through this.
  confirmDiscard = (discard) => discard(),
}) {
  const [kind, setKind] = useState(presetKind);
  const [swapped, setSwapped] = useState(false);
  const [partnerType, setPartnerType] = useState(PARTNER_TYPES[0].id);
  const [partnerStatus, setPartnerStatus] = useState(PARTNER_STATUS[0].id);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [siblingType, setSiblingType] = useState(SIBLING_TYPES[0].id);
  const [parentType, setParentType] = useState(PARENT_TYPES[0].id);
  const [label, setLabel] = useState('');
  const fieldId = useId();
  const [deceasedId, setDeceasedId] = useState(null);

  // What the form opened with, to tell whether anything has been changed.
  const startRef = useRef(null);

  // Sibling links are symmetric, so this doesn't depend on the swap toggle.
  const siblingSuggestion = useMemo(
    () => inferSiblingType(personA, personB, relationships),
    [personA, personB, relationships]
  );
  // The effect below keys off the primitive, not the object: a recompute
  // that reaches the same conclusion must not re-run the reset and wipe
  // whatever the user has already chosen.
  const suggestedSiblingType = siblingSuggestion?.type ?? null;
  const editingId = editing?.id ?? null;

  useEffect(() => {
    if (!open) return;
    const start = {
      kind: editing?.kind || presetKind,
      partnerType: (editing?.kind === 'partner' && editing.type) || PARTNER_TYPES[0].id,
      partnerStatus: editing?.status || PARTNER_STATUS[0].id,
      startDate: editing?.startDate || '',
      endDate: editing?.endDate || '',
      // A new link starts on whatever the parents already on the board imply,
      // when they imply anything at all. Still fully overridable below.
      siblingType:
        (editing ? editing.kind === 'sibling' && editing.type : suggestedSiblingType) || SIBLING_TYPES[0].id,
      parentType: (editing?.kind === 'parent' && editing.type) || PARENT_TYPES[0].id,
      label: editing?.label || '',
      swapped: false,
      deceasedId: null,
    };
    startRef.current = start;
    setKind(start.kind);
    setPartnerType(start.partnerType);
    setPartnerStatus(start.partnerStatus);
    setStartDate(start.startDate);
    setEndDate(start.endDate);
    setSiblingType(start.siblingType);
    setParentType(start.parentType);
    setLabel(start.label);
    setSwapped(start.swapped);
    setDeceasedId(start.deceasedId);
    // Keyed on the edited link's id, not the object: the form is reset once
    // per link opened, not every time the board re-renders underneath it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, presetKind, suggestedSiblingType, editingId]);

  if (!open) return null;

  // Escape, the × and a click outside are easy to do by accident.
  const close = () => {
    const now = {
      kind,
      partnerType,
      partnerStatus,
      startDate,
      endDate,
      siblingType,
      parentType,
      label,
      swapped,
      deceasedId,
    };
    const start = startRef.current;
    if (start && Object.keys(now).some((key) => now[key] !== start[key])) confirmDiscard(onCancel);
    else onCancel();
  };

  const nameOf = (id) => nameById(people, id);

  const a = swapped ? personB : personA;
  const b = swapped ? personA : personB;
  const together = partnerStatus === 'together';

  // "Widowed" only means something once we know who was lost. If the board
  // already says one of them has died, that answers it.
  const alreadyGone = [personA, personB].filter((id) => people[id]?.living === false);
  const needsWhoDied =
    kind === 'partner' && partnerStatus === 'widowed' && alreadyGone.length === 0;
  const chosenDeceased = needsWhoDied ? deceasedId : alreadyGone[0] || null;
  const blocked = needsWhoDied && !deceasedId;

  const siblingChoice = siblingType === 'full' ? 'full' : 'other';
  const chooseSibling = (choice) => {
    if (choice === 'full') setSiblingType('full');
    // Already on Other: keep the kind picked in the list.
    else if (siblingType === 'full') {
      setSiblingType(suggestedSiblingType && suggestedSiblingType !== 'full' ? suggestedSiblingType : 'half');
    }
  };

  const submit = () => {
    if (kind === 'partner') {
      onConfirm(
        'partner',
        a,
        b,
        { type: partnerType, status: partnerStatus, startDate, endDate: together ? '' : endDate },
        partnerStatus === 'widowed' ? chosenDeceased : null
      );
    } else if (kind === 'parent') {
      onConfirm('parent', a, b, { type: parentType });
    } else if (kind === 'sibling') {
      onConfirm('sibling', a, b, { type: siblingType });
    } else {
      onConfirm('other', a, b, { label: label.trim() });
    }
  };

  return (
    <Modal open={open} title={editing ? 'Edit link' : 'How are they related?'} onClose={close} size="md">
      <div className="mb-4 rounded-xl bg-cyan-wash px-3.5 py-3 text-sm text-ink">
        {kind === 'parent' ? (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-medium">{nameOf(a)}</span>
            <span className="text-mist">is the parent of</span>
            <span className="font-medium">{nameOf(b)}</span>
            {!editing && (
              <button
                onClick={() => setSwapped((v) => !v)}
                className="ml-auto rounded-lg border border-cyan/40 px-2 py-1 text-xs font-medium text-cyan-deep transition-colors hover:bg-white"
              >
                Swap
              </button>
            )}
          </div>
        ) : (
          <span>
            <span className="font-medium">{nameOf(a)}</span>
            <span className="text-mist"> and </span>
            <span className="font-medium">{nameOf(b)}</span>
          </span>
        )}
      </div>

      <div className={editing ? 'hidden' : 'space-y-2'}>
        {RELATIONSHIP_KINDS.map((option) => (
          <label
            key={option.id}
            className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${
              kind === option.id
                ? 'border-cyan bg-cyan-wash'
                : 'border-hairline bg-white hover:border-cyan-soft'
            }`}
          >
            <input
              type="radio"
              name="relationship-kind"
              checked={kind === option.id}
              onChange={() => setKind(option.id)}
              className="mt-0.5 h-4 w-4 accent-[#0B6E7C]"
            />
            <span className="min-w-0">
              <span className="block text-sm font-medium text-ink">{option.label}</span>
              <span className="block text-xs leading-snug text-mist">{option.hint}</span>
            </span>
          </label>
        ))}
      </div>

      <div className="mt-4 space-y-3">
        {kind === 'partner' && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <Label>Type</Label>
                <select value={partnerType} onChange={(e) => setPartnerType(e.target.value)} className={field}>
                  {PARTNER_TYPES.map((t) => (
                    <option key={t.id} value={t.id}>{t.label}</option>
                  ))}
                </select>
              </label>
              <div>
                <Label
                  htmlFor={`${fieldId}-status`}
                  hint="Changes the line style on the board — divorced lines get a break mark."
                >
                  Status
                </Label>
                <select
                  id={`${fieldId}-status`}
                  aria-describedby={`${fieldId}-status-hint`}
                  value={partnerStatus}
                  onChange={(e) => setPartnerStatus(e.target.value)}
                  className={field}
                >
                  {PARTNER_STATUS.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </select>
              </div>
            </div>
            {needsWhoDied && (
              <fieldset className="rounded-xl border border-cyan/40 bg-cyan-wash p-3">
                <legend className="px-1 text-xs font-medium text-cyan-deep">
                  Who has passed away?
                </legend>
                <div className="mt-1 space-y-1.5">
                  {[a, b].map((id) => (
                    <label key={id} className="flex cursor-pointer items-center gap-2.5">
                      <input
                        type="radio"
                        name="who-died"
                        checked={deceasedId === id}
                        onChange={() => setDeceasedId(id)}
                        className="h-4 w-4 accent-[#0B6E7C]"
                      />
                      <span className="text-sm text-ink">{nameOf(id)}</span>
                    </label>
                  ))}
                </div>
                <p className="mt-2 text-xs text-mist">
                  They'll be marked as no longer living.
                </p>
              </fieldset>
            )}

            {alreadyGone.length > 0 && partnerStatus === 'widowed' && (
              <p className="rounded-xl bg-paper px-3 py-2 text-xs text-mist">
                {alreadyGone.map(nameOf).join(' and ')}{' '}
                {alreadyGone.length > 1 ? 'are' : 'is'} already marked as no longer living.
              </p>
            )}

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <Label>Year started</Label>
                <YearInput
                  value={startDate}
                  onChange={setStartDate}
                  placeholder="1998"
                  describedBy={`${fieldId}-years-hint`}
                  className={yearField}
                />
              </label>
              <label className="block">
                <Label>Year ended</Label>
                <YearInput
                  value={endDate}
                  onChange={setEndDate}
                  placeholder="2015"
                  disabled={together}
                  describedBy={`${fieldId}-years-hint`}
                  className={yearField}
                />
              </label>
            </div>
            <p id={`${fieldId}-years-hint`} className="text-xs leading-snug text-mist">
              Years are digits only, like 1998. Leave one blank if you're not sure.
            </p>
          </>
        )}

        {kind === 'parent' && (
          <div>
            <Label
              htmlFor={`${fieldId}-parent-type`}
              hint="Anything other than a birth parent draws as a softer dashed line."
            >
              Kind of parent
            </Label>
            <select
              id={`${fieldId}-parent-type`}
              aria-describedby={`${fieldId}-parent-type-hint`}
              value={parentType}
              onChange={(e) => setParentType(e.target.value)}
              className={field}
            >
              {PARENT_TYPES.map((t) => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>
          </div>
        )}

        {kind === 'sibling' && (
          <div className="space-y-2">
            <Label hint="They'll share a row. Parents can be added later, or not at all.">
              <span id={`${fieldId}-sibling-type`}>Kind of siblings</span>
            </Label>
            <RadioGroup
              className="flex gap-2"
              aria-labelledby={`${fieldId}-sibling-type`}
              options={SIBLING_CHOICES}
              value={siblingChoice}
              onChange={chooseSibling}
            >
              {(option, radioProps) => (
                <button
                  key={option.id}
                  {...radioProps}
                  className={`flex-1 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors ${
                    siblingChoice === option.id
                      ? 'border-cyan bg-cyan-wash text-cyan-deep'
                      : 'border-hairline bg-white text-ink hover:border-cyan-soft'
                  }`}
                >
                  {option.label}
                </button>
              )}
            </RadioGroup>

            {siblingType !== 'full' && (
              <select
                aria-label="Kind of siblings"
                value={siblingType}
                onChange={(e) => setSiblingType(e.target.value)}
                className={field}
              >
                {SIBLING_TYPES.filter((t) => t.id !== 'full').map((t) => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </select>
            )}

            {siblingSuggestion && (
              <p className="text-xs leading-snug text-mist">
                {siblingType === siblingSuggestion.type
                  ? `Filled in from the parents already on the board — ${siblingSuggestion.reason.toLowerCase()}`
                  : `The board suggests ${
                      SIBLING_TYPES.find((t) => t.id === siblingSuggestion.type)?.label.toLowerCase() ||
                      siblingSuggestion.type
                    }, but your choice stands.`}
              </p>
            )}
          </div>
        )}

        {kind === 'other' && (
          <label className="block">
            <Label>What to call it</Label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Godmother, guardian, best friend…"
              className={field}
            />
          </label>
        )}
      </div>

      {error && (
        <p className="mt-4 rounded-xl bg-rose/10 px-3 py-2.5 text-sm text-rose">{error}</p>
      )}

      <div className="mt-5 flex gap-2">
        <button
          onClick={onCancel}
          className="flex-1 rounded-xl border border-hairline bg-white px-4 py-2.5 font-medium text-ink transition-colors hover:bg-cyan-wash"
        >
          Cancel
        </button>
        <button
          onClick={submit}
          disabled={blocked}
          title={blocked ? 'Choose which of them has passed away first' : undefined}
          className="flex-1 rounded-xl bg-cyan-deep px-4 py-2.5 font-medium text-white transition-colors hover:bg-ink disabled:cursor-not-allowed disabled:opacity-40"
        >
          {editing ? 'Save changes' : 'Link them'}
        </button>
      </div>
    </Modal>
  );
}
