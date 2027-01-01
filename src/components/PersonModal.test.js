// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement as h } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import PersonModal from './PersonModal';
import RelationshipModal from './RelationshipModal';

afterEach(cleanup);

const ann = { id: 'a', firstName: 'Ann', lastName: 'Lee', gender: 'female', living: true, occupation: '' };
const ben = { id: 'b', firstName: 'Ben', lastName: 'Lee', gender: 'male', living: true };
const marriage = { id: 'r1', kind: 'partner', a: 'a', b: 'b', type: 'marriage', status: 'together' };

function Board({ person = ann, linkOpen = false, onCancelPerson, onCancelLink, onEditRelationship }) {
  const people = { a: person, b: ben };
  const relationships = { r1: marriage };
  return h(
    'div',
    null,
    h(PersonModal, {
      open: true,
      mode: 'edit',
      initialPerson: person,
      people,
      relationships,
      onSave: () => {},
      onCancel: onCancelPerson,
      onEditRelationship,
      onDeleteRelationship: () => {},
    }),
    h(RelationshipModal, {
      open: linkOpen,
      personA: 'a',
      personB: 'b',
      people,
      relationships,
      presetKind: 'partner',
      editing: linkOpen ? marriage : null,
      onConfirm: () => {},
      onCancel: onCancelLink,
    })
  );
}

const occupation = () => screen.getByPlaceholderText("Baker, teacher, ship's engineer…");

describe('editing a link from the person form (F1, F2)', () => {
  it('each link in the form has an Edit button', () => {
    const onEditRelationship = vi.fn();
    render(h(Board, { onEditRelationship }));
    fireEvent.click(screen.getByRole('button', { name: /^Edit link: Married · Ben Lee/ }));
    expect(onEditRelationship).toHaveBeenCalledWith('r1');
  });

  it('a guardian link saved as "ward" is called Legal guardian, and stays that kind when edited (N8)', () => {
    const link = { id: 'r1', kind: 'parent', a: 'a', b: 'b', type: 'ward' };
    const people = { a: ann, b: ben };
    const relationships = { r1: link };
    const onConfirm = vi.fn();
    const form = { open: true, mode: 'edit', initialPerson: ben, people, relationships, onEditRelationship: () => {} };
    render(h(PersonModal, form));
    expect(screen.getByRole('button', { name: /^Edit link: Legal guardian · Ann Lee/ })).toBeTruthy();
    cleanup();

    render(h(RelationshipModal, { open: true, personA: 'a', personB: 'b', people, relationships, editing: link, onConfirm }));
    expect(screen.getByRole('option', { name: 'Legal guardian' }).selected).toBe(true);
    expect(screen.getByRole('option', { name: 'Guardian' }).selected).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(onConfirm).toHaveBeenCalledWith('parent', 'a', 'b', { type: 'ward' });
  });

  it('Escape in the link dialog closes it and keeps unsaved person edits', () => {
    const onCancelPerson = vi.fn();
    const onCancelLink = vi.fn();
    const { rerender } = render(h(Board, { onCancelPerson, onCancelLink, onEditRelationship: () => {} }));
    fireEvent.change(occupation(), { target: { value: 'Pilot' } });

    rerender(h(Board, { linkOpen: true, onCancelPerson, onCancelLink, onEditRelationship: () => {} }));
    fireEvent.keyDown(window, { key: 'Escape' });

    expect(onCancelLink).toHaveBeenCalledTimes(1);
    expect(onCancelPerson).not.toHaveBeenCalled();

    // The parent closes the link dialog in response; the form is untouched.
    rerender(h(Board, { onCancelPerson, onCancelLink, onEditRelationship: () => {} }));
    expect(occupation().value).toBe('Pilot');
  });

  it('a change to the person made from the link dialog merges into the open form', () => {
    const { rerender } = render(h(Board, { onEditRelationship: () => {} }));
    fireEvent.change(occupation(), { target: { value: 'Pilot' } });

    // Saving the link as "widowed" marked Ann as no longer living.
    rerender(h(Board, { person: { ...ann, living: false }, onEditRelationship: () => {} }));

    expect(occupation().value).toBe('Pilot');
    expect(screen.getByRole('radio', { name: 'Deceased' }).getAttribute('aria-checked')).toBe('true');
  });

  it('name fields cap their length (M13)', () => {
    render(h(Board, { onEditRelationship: () => {} }));
    expect(screen.getByPlaceholderText('Amara').maxLength).toBe(80);
    expect(screen.getByPlaceholderText('Okafor').maxLength).toBe(80);
    expect(screen.getByLabelText('Additional names').maxLength).toBe(80);
  });

  it('year fields take digits only, and say so in a hint tied to the field (L4)', () => {
    render(h(PersonModal, { open: true, mode: 'add', people: {}, onSave: () => {}, onCancel: () => {} }));
    const birth = screen.getByPlaceholderText('1953');
    fireEvent.change(birth, { target: { value: 'c. 1890s' } });
    expect(birth.value).toBe('1890');

    const hint = document.getElementById(birth.getAttribute('aria-describedby'));
    expect(hint.textContent).toMatch(/Digits only/);
    expect(hint.textContent).toMatch(/tick Approximate/);

    fireEvent.click(screen.getByRole('radio', { name: 'Deceased' }));
    const death = screen.getByPlaceholderText('2011');
    expect(document.getElementById(death.getAttribute('aria-describedby')).textContent).toMatch(/Digits only/);
  });

  it('partnership years carry the same digits-only hint (L4)', () => {
    render(h(Board, { linkOpen: true, onEditRelationship: () => {} }));
    const started = screen.getByPlaceholderText('1998');
    fireEvent.change(started, { target: { value: 'about 2001' } });
    expect(started.value).toBe('2001');
    expect(document.getElementById(started.getAttribute('aria-describedby')).textContent).toMatch(/digits only/);
  });

  it('a hidden year of death is dropped when saving someone marked alive (L5)', () => {
    const onSave = vi.fn();
    render(h(PersonModal, { open: true, mode: 'add', people: {}, onSave, onCancel: () => {} }));
    fireEvent.change(screen.getByPlaceholderText('Amara'), { target: { value: 'Dot' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Deceased' }));
    fireEvent.change(screen.getByPlaceholderText('2011'), { target: { value: '1999' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Alive' }));
    expect(screen.queryByPlaceholderText('2011')).toBe(null);

    fireEvent.click(screen.getByRole('button', { name: 'Add person' }));

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ living: true, deathYear: '' }));
  });

  it('a deceased person keeps their year of death on save (L5)', () => {
    const onSave = vi.fn();
    render(h(PersonModal, { open: true, mode: 'add', people: {}, onSave, onCancel: () => {} }));
    fireEvent.click(screen.getByRole('radio', { name: 'Deceased' }));
    fireEvent.change(screen.getByPlaceholderText('2011'), { target: { value: '1999' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add person' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ living: false, deathYear: '1999' }));
  });

  it('opening the form for a different person starts fresh', () => {
    const { rerender } = render(h(Board, { onEditRelationship: () => {} }));
    fireEvent.change(occupation(), { target: { value: 'Pilot' } });

    rerender(h(Board, { person: { ...ann, id: 'z', firstName: 'Zoe' }, onEditRelationship: () => {} }));

    expect(occupation().value).toBe('');
    expect(screen.getByPlaceholderText('Amara').value).toBe('Zoe');
  });
});

describe('arrow keys move between radio choices (18)', () => {
  const radio = (name) => screen.getByRole('radio', { name });
  const press = (key, more = {}) => fireEvent.keyDown(document.activeElement, { key, ...more });
  const chosen = (name) => radio(name).getAttribute('aria-checked') === 'true';

  it('they choose as they move, wrapping round, and only the chosen one is a Tab stop', () => {
    render(h(PersonModal, { open: true, mode: 'add', people: {}, onSave: () => {}, onCancel: () => {} }));
    expect([radio('Alive').tabIndex, radio('Deceased').tabIndex]).toEqual([0, -1]);
    radio('Alive').focus();

    press('ArrowRight');
    expect(document.activeElement).toBe(radio('Deceased'));
    expect(chosen('Deceased')).toBe(true);
    expect([radio('Alive').tabIndex, radio('Deceased').tabIndex]).toEqual([-1, 0]);

    press('ArrowDown');
    expect(document.activeElement).toBe(radio('Alive'));
    press('ArrowUp');
    expect(chosen('Deceased')).toBe(true);
    press('ArrowLeft');
    expect(chosen('Alive')).toBe(true);
  });

  it("leaves the browser's own shortcuts (Alt + Left) alone", () => {
    render(h(PersonModal, { open: true, mode: 'add', people: {}, onSave: () => {}, onCancel: () => {} }));
    radio('Alive').focus();
    press('ArrowLeft', { altKey: true });
    expect(chosen('Alive')).toBe(true);
  });
});

// jsdom doesn't turn Enter in a field into a submit the way a browser does,
// so these check what the browser needs for it: a form with one submit button.
describe('Enter in a field saves the person form', () => {
  const firstName = () => screen.getByPlaceholderText('Amara');

  it('adding: submitting the form saves what was typed, once', () => {
    const onSave = vi.fn();
    render(h(PersonModal, { open: true, mode: 'add', people: {}, onSave, onCancel: () => {} }));
    fireEvent.change(firstName(), { target: { value: 'Dot' } });
    expect(firstName().form).not.toBe(null);

    act(() => firstName().form.requestSubmit());

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ firstName: 'Dot' }));
  });

  it('editing: only Save changes submits, so Enter can never delete, unlink or cancel', () => {
    render(
      h(PersonModal, {
        open: true,
        mode: 'edit',
        initialPerson: ann,
        people: { a: ann, b: ben },
        relationships: { r1: marriage },
        onSave: () => {},
        onCancel: () => {},
        onRequestDelete: () => {},
        onEditRelationship: () => {},
        onDeleteRelationship: () => {},
      })
    );
    const buttons = Array.from(firstName().form.querySelectorAll('button'));
    expect(buttons.filter((b) => b.type === 'submit').map((b) => b.textContent)).toEqual(['Save changes']);
    expect(buttons.map((b) => b.textContent)).toEqual(expect.arrayContaining(['Delete', 'Cancel', 'Unlink']));
  });

  it('holding Enter down does not save: the press that opened the form is still going', () => {
    render(h(PersonModal, { open: true, mode: 'add', people: {}, onSave: () => {}, onCancel: () => {} }));
    // fireEvent returns false when the key's own action was cancelled.
    expect(fireEvent.keyDown(firstName(), { key: 'Enter', repeat: true })).toBe(false);
    expect(fireEvent.keyDown(firstName(), { key: 'Enter' })).toBe(true);
    // Notes still takes as many new lines as you like.
    const notes = screen.getByPlaceholderText('Anything worth remembering about them.');
    expect(fireEvent.keyDown(notes, { key: 'Enter', repeat: true })).toBe(true);
  });
});

describe('approximate years', () => {
  const box = (which) => screen.getByRole('checkbox', { name: `${which} year is approximate` });
  const open = (props) => {
    const spies = { onSave: vi.fn(), onCancel: vi.fn(), confirmDiscard: vi.fn() };
    render(h(PersonModal, { open: true, mode: 'add', people: {}, ...spies, ...props }));
    return spies;
  };

  it('each year has its own box, greyed out while the year is blank', () => {
    const { onSave } = open();
    fireEvent.click(screen.getByRole('radio', { name: 'Deceased' }));
    expect(box('Birth').disabled).toBe(true);
    expect(box('Death').disabled).toBe(true);

    fireEvent.change(screen.getByLabelText('Year of birth'), { target: { value: '1890' } });
    expect(box('Birth').disabled).toBe(false);
    expect(box('Death').disabled).toBe(true);
    fireEvent.click(box('Birth'));
    fireEvent.click(screen.getByRole('button', { name: 'Add person' }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ birthYear: '1890', birthYearApprox: true, deathYearApprox: false })
    );
  });

  it('opens with the boxes as saved, and keeps a tick while the year is retyped', () => {
    open({ mode: 'edit', initialPerson: { ...ann, birthYear: '1890', birthYearApprox: true } });
    const year = screen.getByLabelText('Year of birth');
    expect(box('Birth').checked).toBe(true);
    fireEvent.change(year, { target: { value: '' } });
    expect(box('Birth').checked).toBe(false);
    fireEvent.change(year, { target: { value: '1891' } });
    expect(box('Birth').checked).toBe(true);
  });

  it('marking someone alive drops the death year and its tick', () => {
    const person = { ...ann, living: false, deathYear: '1950', deathYearApprox: true };
    const { onSave } = open({ mode: 'edit', initialPerson: person });
    expect(box('Death').checked).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: 'Alive' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ deathYear: '', deathYearApprox: false }));
  });

  it('a tick alone counts as an unsaved change', () => {
    const { confirmDiscard, onCancel } = open({ mode: 'edit', initialPerson: { ...ann, birthYear: '1890' } });
    fireEvent.click(box('Birth'));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(confirmDiscard).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });
});
