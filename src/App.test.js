// @vitest-environment jsdom
//
// The whole App with its two outside-world pieces stubbed: the Konva board
// (jsdom can't draw a canvas, and nothing here is about the board) and the
// Drive hook (so a Drive conflict question can be made to arrive on cue).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement as h } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const drive = vi.hoisted(() => ({
  state: {
    configured: false,
    status: 'signed-out',
    conflict: null,
    errorMessage: null,
    resolveConflict: () => {},
  },
}));

// The stub keeps the props it was last given, so a test can do what the
// board would do (open its click menu, for instance).
const canvas = vi.hoisted(() => ({ props: null }));
vi.mock('./components/Canvas', () => ({
  default: (props) => {
    canvas.props = props;
    return null;
  },
}));
vi.mock('./hooks/useDriveSync', () => ({ useDriveSync: () => drive.state }));

import App from './App';

const KEY = 'family-tree/graph/v1';
const P = (id, firstName, x) => ({ id, firstName, lastName: 'Lee', gender: 'female', living: true, position: { x, y: 120 } });

const dialogTitles = () => screen.queryAllByRole('dialog', { hidden: true }).map((d) => d.getAttribute('aria-label'));
const escape = () => fireEvent.keyDown(window, { key: 'Escape' });

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem(
    KEY,
    JSON.stringify({ version: 1, people: { a: P('a', 'Ann', 360), b: P('b', 'Bea', 562) }, relationships: {} })
  );
  drive.state = { ...drive.state, conflict: null, resolveConflict: vi.fn() };
});

afterEach(cleanup);

function openLinkDialog() {
  fireEvent.click(screen.getByRole('button', { name: /^Ann Lee/ }));
  fireEvent.click(screen.getByRole('button', { name: /^Bea Lee/ }), { shiftKey: true });
  fireEvent.click(screen.getAllByRole('button', { name: /Link two people/ })[0]);
  expect(dialogTitles()).toContain('How are they related?');
}

describe('Escape with stacked dialogs (F7)', () => {
  it('closes only the question on top, never the link dialog underneath', () => {
    const { rerender } = render(h(App));
    openLinkDialog();

    // A Drive conflict arrives while the link dialog is open, and is asked
    // on top of it.
    drive.state = { ...drive.state, conflict: { driveSavedAt: '2026-01-01T00:00:00Z' } };
    act(() => rerender(h(App)));
    expect(dialogTitles()).toEqual(['How are they related?', 'Different tree on Google Drive']);

    escape();

    // Escape answered the question on top ("Keep this device") ...
    expect(drive.state.resolveConflict).toHaveBeenCalledWith('keep-local');
    // ... and the link dialog underneath is still there.
    expect(dialogTitles()).toEqual(['How are they related?']);
  });

  it('a second Escape then closes the link dialog itself', () => {
    render(h(App));
    openLinkDialog();

    escape();

    expect(dialogTitles()).toEqual([]);
  });

  it('with no dialog open, Escape still clears the selection', () => {
    render(h(App));
    fireEvent.click(screen.getByRole('button', { name: /^Ann Lee/ }));
    expect(screen.getByText('1 selected')).toBeTruthy();

    escape();

    expect(screen.getByText('0 selected')).toBeTruthy();
  });
});

describe('the board click menu', () => {
  const menuItems = () => screen.queryAllByRole('menuitem').map((b) => b.textContent);

  it('a click on empty board with nobody selected offers Add person here, which adds someone there', () => {
    render(h(App));
    act(() => canvas.props.onBoardClickMenu(400, 300, 900));
    expect(menuItems()).toEqual(['Add person here', 'Select multiple']);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add person here' }));
    expect(dialogTitles()).toContain('Add a person');
  });

  it('the right-click board menu keeps its own item and gains Select multiple', () => {
    render(h(App));
    act(() => canvas.props.onCanvasContextMenu(400, 300, 900));
    expect(menuItems()).toEqual(['Add a person here', 'Select multiple']);
  });

  it('tells the board while a menu is open, so the click that closes it does nothing else', () => {
    render(h(App));
    expect(canvas.props.menuOpen).toBe(false);
    act(() => canvas.props.onBoardClickMenu(400, 300, 900));
    expect(canvas.props.menuOpen).toBe(true);
  });
});

describe('Select multiple', () => {
  const menuItems = () => screen.queryAllByRole('menuitem').map((b) => b.textContent);

  it('choosing it from the board click menu arms the tool on the board', () => {
    render(h(App));
    expect(canvas.props.selectArmed).toBe(false);
    act(() => canvas.props.onBoardClickMenu(400, 300, 900));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Select multiple' }));
    expect(canvas.props.selectArmed).toBe(true);
    act(() => canvas.props.onSelectArmedChange(false));
    expect(canvas.props.selectArmed).toBe(false);
  });

  it('a person menu (right-click or long-press) offers it too, just before Delete', () => {
    render(h(App));
    act(() => canvas.props.onPersonContextMenu('a', 400, 300));
    const items = menuItems();
    expect(items.slice(-2)).toEqual(['Select multiple', 'Delete']);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Select multiple' }));
    expect(canvas.props.selectArmed).toBe(true);
  });
});

// The browser tells a tab about another tab's save with a `storage` event.
describe('the same tree open in two tabs', () => {
  const saved = () => JSON.parse(window.localStorage.getItem(KEY)).people;
  const names = () => Object.values(saved()).map((p) => p.firstName).sort();
  const onBoard = () => Object.values(canvas.props.people).map((p) => p.firstName).sort();
  const question = 'This tree was changed in another tab';

  const writeFromOtherTab = (people) =>
    window.localStorage.setItem(KEY, JSON.stringify({ version: 1, people, relationships: {} }));
  const announce = () => act(() => void window.dispatchEvent(new StorageEvent('storage', { key: KEY })));
  const withCy = () => ({ ...saved(), c: P('c', 'Cy', 764) });

  function addPerson(firstName) {
    fireEvent.click(screen.getAllByRole('button', { name: 'Add person' })[0]);
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: firstName } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Add person' }).pop());
  }

  it("shows the other tab's save, so the next edit here keeps it", () => {
    render(h(App));
    writeFromOtherTab(withCy());
    announce();
    expect(onBoard()).toEqual(['Ann', 'Bea', 'Cy']);

    addPerson('Dee');
    expect(dialogTitles()).toEqual([]);
    expect(names()).toEqual(['Ann', 'Bea', 'Cy', 'Dee']);
  });

  it('does not write back what it just picked up', () => {
    render(h(App));
    writeFromOtherTab(withCy());
    const raw = window.localStorage.getItem(KEY);
    announce();
    expect(window.localStorage.getItem(KEY)).toBe(raw);
  });

  it('asks before saving over a change it was never told about', () => {
    render(h(App));
    writeFromOtherTab(withCy());
    addPerson('Dee');
    expect(dialogTitles()).toEqual([question]);
    expect(names()).toEqual(['Ann', 'Bea', 'Cy']);
  });

  it("dismissing the question takes the other tab's version; Undo brings this tab's back", () => {
    render(h(App));
    writeFromOtherTab(withCy());
    addPerson('Dee');
    escape();
    expect(dialogTitles()).toEqual([]);
    expect(onBoard()).toEqual(['Ann', 'Bea', 'Cy']);

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(names()).toEqual(['Ann', 'Bea', 'Dee']);
  });

  it("keeping this tab's version saves it; Undo brings the other tab's back", () => {
    render(h(App));
    writeFromOtherTab(withCy());
    addPerson('Dee');
    fireEvent.click(screen.getByRole('button', { name: "Keep this tab's" }));
    expect(names()).toEqual(['Ann', 'Bea', 'Dee']);

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(names()).toEqual(['Ann', 'Bea', 'Cy']);
  });

  it('catches up when the tab is shown again, even if it missed the event', () => {
    render(h(App));
    writeFromOtherTab(withCy());
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(onBoard()).toEqual(['Ann', 'Bea', 'Cy']);
  });

  it('closes the form of someone deleted in the other tab, and says so', () => {
    render(h(App));
    act(() => canvas.props.onEditPerson('b'));
    expect(dialogTitles()).toEqual(['Edit person']);
    writeFromOtherTab({ a: saved().a });
    announce();
    expect(dialogTitles()).toEqual([]);
    expect(screen.getByText(/no longer on the board/)).toBeTruthy();
  });

  it("never overwrites another tab's save that this version can't read", () => {
    render(h(App));
    const newer = JSON.stringify({ version: 2, people: { z: {} } });
    window.localStorage.setItem(KEY, newer);
    announce();
    addPerson('Dee');
    expect(window.localStorage.getItem(KEY)).toBe(newer);
    expect(screen.getByText(/Saving is paused in this tab/)).toBeTruthy();
  });
});

describe('Add a sibling', () => {
  // Kid has one adoptive parent and one whose link predates the type field.
  const family = {
    version: 1,
    people: { a: P('a', 'Ann', 360), b: P('b', 'Bea', 562), k: { ...P('k', 'Kid', 461), position: { x: 461, y: 330 } } },
    relationships: {
      r1: { id: 'r1', kind: 'parent', a: 'a', b: 'k', type: 'adoptive' },
      r2: { id: 'r2', kind: 'parent', a: 'b', b: 'k' },
    },
  };

  it("copies each parent link's own type, never turning an adoptive parent into a birth one", () => {
    window.localStorage.setItem(KEY, JSON.stringify(family));
    render(h(App));
    act(() => canvas.props.onPersonContextMenu('k', 400, 300));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add a sibling' }));
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Sib' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Add person' }).pop());

    const { people, relationships } = JSON.parse(window.localStorage.getItem(KEY));
    const sib = Object.values(people).find((p) => p.firstName === 'Sib');
    const links = Object.values(relationships).filter((r) => r.b === sib.id);
    expect(links.map((r) => [r.kind, r.a, r.type]).sort()).toEqual([
      ['parent', 'a', 'adoptive'],
      ['parent', 'b', undefined],
    ]);
  });
});

describe('when the browser refuses to save', () => {
  let full;
  const names = () => Object.values(JSON.parse(window.localStorage.getItem(KEY)).people).map((p) => p.firstName);
  const notice = () => screen.queryByText(/^Not saved/, { selector: 'strong' });

  beforeEach(() => {
    full = false;
    const real = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function setItem(...args) {
      if (full) throw new DOMException('full', 'QuotaExceededError');
      return real.apply(this, args);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  function addPerson(firstName) {
    fireEvent.click(screen.getAllByRole('button', { name: 'Add person' })[0]);
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: firstName } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Add person' }).pop());
  }

  it('says "Not saved" for as long as it is true, and the panel stops claiming otherwise', () => {
    vi.useFakeTimers();
    render(h(App));
    expect(notice()).toBe(null);
    expect(screen.getByText(/Saved automatically/)).toBeTruthy();

    full = true;
    addPerson('Dee');
    act(() => void vi.advanceTimersByTime(60000));
    expect(notice()).toBeTruthy();
    expect(screen.queryByText(/Saved automatically/)).toBe(null);
  });

  it('still says so with the panel collapsed', () => {
    render(h(App));
    full = true;
    addPerson('Dee');
    fireEvent.click(screen.getByRole('button', { name: 'Collapse the panel' }));
    expect(notice()).toBeTruthy();
  });

  it('goes away once a later change saves', () => {
    render(h(App));
    full = true;
    addPerson('Dee');
    full = false;
    addPerson('Eve');
    expect(notice()).toBe(null);
    expect(names()).toEqual(['Ann', 'Bea', 'Dee', 'Eve']);
  });

  it('Try again saves without needing another change, and stays if it fails again', () => {
    render(h(App));
    full = true;
    addPerson('Dee');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(notice()).toBeTruthy();

    full = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(notice()).toBe(null);
    expect(names()).toEqual(['Ann', 'Bea', 'Dee']);
  });

  it('says so too while autosave is paused to protect an unreadable save', () => {
    window.localStorage.setItem(KEY, '{"version":1,"people":');
    full = true; // no room for the backup copy, so autosave pauses
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }));
    render(h(App));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(notice()).toBeTruthy();

    // The way out is still there after the message is dismissed.
    full = false;
    fireEvent.click(screen.getByRole('button', { name: 'Download the old copy' }));
    expect(notice()).toBe(null);
    vi.unstubAllGlobals();
  });
});

describe('closing a form with unsaved changes', () => {
  const question = 'Discard your changes?';
  const firstName = () => screen.getByLabelText('First name');
  const backdropOf = (title) => screen.getByRole('dialog', { name: title }).parentElement;
  const openAdd = () => fireEvent.click(screen.getAllByRole('button', { name: 'Add person' })[0]);

  it.each([
    ['a click outside', () => fireEvent.mouseDown(backdropOf('Add a person'))],
    ['Escape', escape],
    ['the × button', () => fireEvent.click(screen.getByRole('button', { name: 'Close' }))],
  ])('%s asks first, and Keep editing loses nothing', (_, close) => {
    render(h(App));
    openAdd();
    fireEvent.change(firstName(), { target: { value: 'Dee' } });
    close();
    expect(dialogTitles()).toEqual(['Add a person', question]);

    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(dialogTitles()).toEqual(['Add a person']);
    expect(firstName().value).toBe('Dee');
  });

  it("a click outside doesn't take focus from the question it opens", () => {
    render(h(App));
    openAdd();
    fireEvent.change(firstName(), { target: { value: 'Dee' } });
    // fireEvent returns false when the default (moving focus to the page) is prevented.
    expect(fireEvent.mouseDown(backdropOf('Add a person'))).toBe(false);
    expect(document.activeElement.textContent).toBe('Keep editing');
  });

  it('Escape on the question itself keeps the form', () => {
    render(h(App));
    openAdd();
    fireEvent.change(firstName(), { target: { value: 'Dee' } });
    escape();
    escape();
    expect(dialogTitles()).toEqual(['Add a person']);
    expect(firstName().value).toBe('Dee');
  });

  it('Discard closes the form and saves nothing', () => {
    render(h(App));
    act(() => canvas.props.onEditPerson('a'));
    fireEvent.change(firstName(), { target: { value: 'Anna' } });
    escape();
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(dialogTitles()).toEqual([]);
    expect(canvas.props.people.a.firstName).toBe('Ann');
  });

  it("doesn't ask when nothing changed, or when a change was put back", () => {
    render(h(App));
    openAdd();
    escape();
    expect(dialogTitles()).toEqual([]);

    act(() => canvas.props.onEditPerson('a'));
    fireEvent.change(firstName(), { target: { value: 'Anna' } });
    fireEvent.change(firstName(), { target: { value: 'Ann' } });
    escape();
    expect(dialogTitles()).toEqual([]);
  });

  it("doesn't ask on Cancel, which already says it", () => {
    render(h(App));
    openAdd();
    fireEvent.change(firstName(), { target: { value: 'Dee' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(dialogTitles()).toEqual([]);
  });

  it('the link dialog counts Swap as a change, and swapping back as none', () => {
    render(h(App));
    openLinkDialog();
    fireEvent.click(screen.getByRole('radio', { name: /Parent and child/ }));
    escape();
    expect(dialogTitles()).toContain(question);
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));

    window.localStorage.setItem(
      KEY,
      JSON.stringify({
        version: 1,
        people: { a: P('a', 'Ann', 360), b: P('b', 'Bea', 562) },
        relationships: { r: { id: 'r', kind: 'parent', a: 'a', b: 'b', type: 'step' } },
      })
    );
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: KEY })));
    act(() => canvas.props.onDropOverlap('a', 'b'));
    fireEvent.click(screen.getByRole('radio', { name: /Parent and child/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Swap' }));
    fireEvent.click(screen.getByRole('radio', { name: /^Partners/ }));
    escape();
    expect(dialogTitles()).toContain(question);
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    fireEvent.click(screen.getByRole('radio', { name: /Parent and child/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Swap' }));
    fireEvent.click(screen.getByRole('radio', { name: /^Partners/ }));
    escape();
    expect(dialogTitles()).toEqual([]);
  });

  it('the link dialog asks too', () => {
    render(h(App));
    openLinkDialog();
    fireEvent.change(screen.getByLabelText('Year started'), { target: { value: '1998' } });
    escape();
    expect(dialogTitles()).toEqual(['How are they related?', question]);
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(screen.getByLabelText('Year started').value).toBe('1998');
    escape();
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(dialogTitles()).toEqual([]);
  });
});
