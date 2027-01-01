// @vitest-environment jsdom
//
// The whole App with its two outside-world pieces stubbed: the Konva board
// (jsdom can't draw a canvas, and nothing here is about the board) and the
// Drive hook (so a Drive conflict question can be made to arrive on cue).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement as h } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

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
  drive.state = { ...drive.state, conflict: null, resolveConflict: vi.fn(), deferConflict: vi.fn() };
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

    // Escape put off the question on top ("Decide later") ...
    expect(drive.state.deferConflict).toHaveBeenCalledTimes(1);
    expect(drive.state.resolveConflict).not.toHaveBeenCalled();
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

describe('someone with only a last name (F13)', () => {
  it('is called the same thing in the people list as in dialogs', () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ version: 1, people: { s: { ...P('s', '', 360), lastName: 'Solo' } }, relationships: {} })
    );
    render(h(App));
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Solo' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(screen.getByRole('dialog').textContent).toContain('Solo');
    expect(document.body.textContent).not.toContain('Unnamed');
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

  // Kid's sibling Mel is already linked to Kid; Sib joins them both.
  const link = (id, a, b, type) => ({ [id]: { id, kind: 'parent', a, b, type } });
  it.each([
    ['adopted, when they share adoptive parents', 'adopted', 'adopted',
      { ...link('r1', 'a', 'k', 'adoptive'), ...link('r2', 'b', 'k', 'adoptive'), ...link('r3', 'a', 'm', 'adoptive'), ...link('r4', 'b', 'm', 'adoptive') }],
    ['adopted, when only the newcomer’s side is adoptive', 'adopted', 'adopted',
      { ...link('r1', 'a', 'k', 'adoptive'), ...link('r2', 'b', 'k', 'adoptive'), ...link('r3', 'a', 'm', 'birth'), ...link('r4', 'b', 'm', 'birth') }],
    ['half, when they share one birth parent', 'half', 'half',
      { ...link('r1', 'a', 'k', 'birth'), ...link('r2', 'b', 'k', 'birth'), ...link('r3', 'a', 'm', 'birth'), ...link('r4', 'c', 'm', 'birth') }],
    ['full, when they share both birth parents', 'full', 'full',
      { ...link('r1', 'a', 'k', 'birth'), ...link('r2', 'b', 'k', 'birth'), ...link('r3', 'a', 'm', 'birth'), ...link('r4', 'b', 'm', 'birth') }],
    ['full, when no parents are on record', 'full', 'full', {}],
  ])('links the newcomer to the rest of the sibling group as %s', (_, expected, kidAndMel, parents) => {
    const people = {
      ...family.people,
      c: P('c', 'Cat', 764),
      m: { ...P('m', 'Mel', 663), position: { x: 663, y: 330 } },
    };
    const relationships = { ...parents, s1: { id: 's1', kind: 'sibling', a: 'k', b: 'm', type: kidAndMel } };
    window.localStorage.setItem(KEY, JSON.stringify({ version: 1, people, relationships }));
    render(h(App));
    act(() => canvas.props.onPersonContextMenu('k', 400, 300));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add a sibling' }));
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Sib' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Add person' }).pop());

    const saved = JSON.parse(window.localStorage.getItem(KEY));
    const sib = Object.values(saved.people).find((p) => p.firstName === 'Sib');
    const withMel = Object.values(saved.relationships).filter(
      (r) => r.kind === 'sibling' && [r.a, r.b].includes(sib.id) && [r.a, r.b].includes('m')
    );
    expect(withMel.map((r) => r.type)).toEqual([expected]);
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

describe('Save a copy and Open a copy', () => {
  const REPLACED = 'family-tree/graph/v1/replaced';
  const question = 'Open this copy?';
  let downloads;
  let refuse; // storage keys the browser refuses to write

  beforeEach(() => {
    downloads = [];
    refuse = () => false;
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: (blob) => downloads.push({ blob }) && 'blob:x', revokeObjectURL: () => {} })
    );
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() {
      downloads[downloads.length - 1].name = this.download;
    });
    const real = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function setItem(key, value) {
      if (refuse(key)) throw new DOMException('full', 'QuotaExceededError');
      return real.call(this, key, value);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const button = (name) => screen.getByRole('button', { name });
  const onBoard = () => Object.values(canvas.props.people).map((p) => p.firstName).sort();
  const namesIn = (raw) => Object.values(JSON.parse(raw).people).map((p) => p.firstName).sort();
  const savedNames = () => namesIn(window.localStorage.getItem(KEY));
  const copyOf = (people, relationships = {}) => JSON.stringify({ version: 1, people, relationships });
  const oneCy = copyOf({ c: P('c', 'Cy', 360) });

  async function openFile(text) {
    const input = document.querySelector('input[type="file"]');
    await act(async () => {
      fireEvent.change(input, { target: { files: [new File([text], 'copy.json', { type: 'application/json' })] } });
      await new Promise((r) => setTimeout(r, 20));
    });
  }

  it('Save a copy downloads the whole tree, and that file opens again as it was', async () => {
    render(h(App));
    fireEvent.click(button('Save a copy'));
    expect(downloads[0].name).toMatch(/^family-tree-\d{4}-\d\d-\d\d\.json$/);
    const before = canvas.props.people;
    const text = await downloads[0].blob.text();

    fireEvent.click(button('Clear the board'));
    fireEvent.click(button('Clear board'));
    expect(onBoard()).toEqual([]);
    await openFile(text);
    // Nothing on the board to lose, so nothing to ask.
    expect(dialogTitles()).toEqual([]);
    expect(canvas.props.people).toEqual(before);
  });

  it('asks before replacing a tree; Escape keeps it', async () => {
    render(h(App));
    await openFile(oneCy);
    expect(dialogTitles()).toEqual([question]);
    expect(screen.getByRole('dialog').textContent).toMatch(/1 person and 0 links.*2 people/);
    expect(onBoard()).toEqual(['Ann', 'Bea']);

    escape();
    expect(dialogTitles()).toEqual([]);
    expect(savedNames()).toEqual(['Ann', 'Bea']);
    expect(window.localStorage.getItem(REPLACED)).toBe(null);
  });

  it('opening is one undo step, and keeps the replaced tree as a backup', async () => {
    render(h(App));
    await openFile(oneCy);
    fireEvent.click(button('Open the copy'));
    expect(dialogTitles()).toEqual([]);
    expect(savedNames()).toEqual(['Cy']);
    expect(namesIn(window.localStorage.getItem(REPLACED))).toEqual(['Ann', 'Bea']);

    fireEvent.click(button('Undo'));
    expect(savedNames()).toEqual(['Ann', 'Bea']);
  });

  it('the replaced tree can be opened again after a reload, with the same question', async () => {
    const { unmount } = render(h(App));
    await openFile(oneCy);
    fireEvent.click(button('Open the copy'));
    unmount();
    render(h(App));
    expect(onBoard()).toEqual(['Cy']);

    fireEvent.click(button(/^Open the tree you replaced/));
    expect(dialogTitles()).toEqual([question]);
    fireEvent.click(button('Open the copy'));
    expect(savedNames()).toEqual(['Ann', 'Bea']);
    // Only the latest is kept.
    expect(namesIn(window.localStorage.getItem(REPLACED))).toEqual(['Cy']);
  });

  it.each([
    ['not JSON', 'hello', /couldn't be read/],
    ['JSON that is not a tree', '[1,2]', /couldn't be read/],
    ['another app version', '{"version":2,"people":{"z":{}}}', /different version/],
    ['no people', '{"version":1,"people":{},"relationships":{}}', /no people/],
  ])('refuses %s and says why, changing nothing', async (_, text, reason) => {
    render(h(App));
    const before = window.localStorage.getItem(KEY);
    await openFile(text);
    expect(dialogTitles()).toEqual([]);
    expect(screen.getByText(reason)).toBeTruthy();
    expect(onBoard()).toEqual(['Ann', 'Bea']);
    expect(window.localStorage.getItem(KEY)).toBe(before);
  });

  it('counts the broken records it will skip', async () => {
    render(h(App));
    await openFile(copyOf({ c: P('c', 'Cy', 360), d: null }, { r: { kind: 'partner', a: 'c', b: 'constructor' } }));
    expect(screen.getByRole('dialog').textContent).toMatch(/2 broken records/);
    fireEvent.click(button('Open the copy'));
    expect(onBoard()).toEqual(['Cy']);
    expect(canvas.props.relationships).toEqual({});
  });

  it('Save a copy first downloads the current tree and leaves the question open', async () => {
    render(h(App));
    await openFile(oneCy);
    fireEvent.click(button('Save a copy first'));
    expect(namesIn(await downloads[0].blob.text())).toEqual(['Ann', 'Bea']);
    expect(dialogTitles()).toEqual([question]);
    expect(onBoard()).toEqual(['Ann', 'Bea']);
  });

  it("won't replace a tree it can't back up until a copy has been downloaded", async () => {
    render(h(App));
    refuse = (key) => key === REPLACED;
    await openFile(oneCy);
    fireEvent.click(button('Open the copy'));

    expect(dialogTitles()).toEqual([question]);
    expect(screen.getByText(/couldn't be backed up/)).toBeTruthy();
    expect(button('Open the copy').disabled).toBe(true);
    expect(savedNames()).toEqual(['Ann', 'Bea']);

    fireEvent.click(button('Save a copy first'));
    expect(downloads).toHaveLength(1);
    expect(savedNames()).toEqual(['Ann', 'Bea']);
    fireEvent.click(button('Open the copy'));
    expect(savedNames()).toEqual(['Cy']);
  });

  it('a downloaded copy only counts for the tree it was made from', async () => {
    render(h(App));
    refuse = (key) => key === REPLACED;
    await openFile(oneCy);
    fireEvent.click(button('Save a copy first'));
    // Another tab adds Eve while the question is open.
    window.localStorage.setItem(KEY, copyOf({ a: P('a', 'Ann', 360), b: P('b', 'Bea', 562), e: P('e', 'Eve', 764) }));
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: KEY })));
    fireEvent.click(button('Open the copy'));
    expect(onBoard()).toEqual(['Ann', 'Bea', 'Eve']);
    expect(button('Open the copy').disabled).toBe(true);
  });

  it('Delete and Undo keys do nothing to the board behind the question', async () => {
    render(h(App));
    fireEvent.click(screen.getByRole('button', { name: /^Ann Lee/ }));
    await openFile(oneCy);
    fireEvent.keyDown(window, { key: 'Delete' });
    expect(dialogTitles()).toEqual([question]);
  });

  it("asks which to keep when another tab saved something this one hasn't seen", async () => {
    render(h(App));
    window.localStorage.setItem(KEY, copyOf({ z: P('z', 'Zed', 360) }));
    await openFile(oneCy);
    fireEvent.click(button('Open the copy'));
    expect(dialogTitles()).toEqual(['This tree was changed in another tab']);
    expect(savedNames()).toEqual(['Zed']);
    fireEvent.click(button("Keep this tab's"));
    expect(savedNames()).toEqual(['Cy']);
  });

  it('lists a save that was kept aside, to download or delete but not open', async () => {
    window.localStorage.setItem(KEY, '{"version":1,"people":');
    render(h(App));
    expect(screen.queryByRole('button', { name: /^Open the/ })).toBe(null);
    fireEvent.click(button(/^Download the older save/));
    expect(await downloads[0].blob.text()).toBe('{"version":1,"people":');

    const kept = () => Object.keys(window.localStorage).filter((k) => k.includes('/backup-'));
    fireEvent.click(button(/^Delete the older save/));
    expect(kept()).toHaveLength(1);
    fireEvent.click(button('Delete backup'));
    expect(kept()).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /older save/ })).toBe(null);
  });
});

describe('the menu of a line', () => {
  const at = () => {
    const { left, top } = screen.getByRole('menu').style;
    return [left, top];
  };

  it.each([
    ['clicked', { type: 'mouseup', clientX: 200, clientY: 300 }],
    // A touch has no position of its own; the finger that lifted does.
    ['tapped', { type: 'touchend', touches: [], changedTouches: [{ clientX: 200, clientY: 300 }] }],
  ])('opens where the line was %s', (_, evt) => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({
        version: 1,
        people: { a: P('a', 'Ann', 360), b: P('b', 'Bea', 562) },
        relationships: { r: { id: 'r', kind: 'partner', a: 'a', b: 'b' } },
      })
    );
    render(h(App));
    act(() => canvas.props.onRelationshipClick('r', { evt }));
    expect(at()).toEqual(['200px', '300px']);
  });
});

describe('exporting an empty board (16)', () => {
  const empty = { version: 1, people: {}, relationships: {} };

  it('is not offered, in the panel or the collapsed rail', () => {
    window.localStorage.setItem(KEY, JSON.stringify(empty));
    render(h(App));
    expect(screen.getByRole('button', { name: 'Export' }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Collapse the panel' }));
    expect(screen.getByRole('button', { name: 'Export' }).disabled).toBe(true);
  });

  it('is refused if another tab empties the board while the export dialog is open', async () => {
    render(h(App));
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    window.localStorage.setItem(KEY, JSON.stringify(empty));
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: KEY })));

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save PNG' })));

    expect(screen.getByText(/nobody on the board to export/)).toBeTruthy();
    expect(dialogTitles()).toEqual([]);
  });
});

describe('Unlink in the person form (18)', () => {
  beforeEach(() => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({
        version: 1,
        people: { a: P('a', 'Ann', 360), b: P('b', 'Bea', 562), c: P('c', 'Cy', 764), d: P('d', 'Dee', 966) },
        relationships: {
          r1: { id: 'r1', kind: 'other', a: 'a', b: 'b', label: 'Friend' },
          r2: { id: 'r2', kind: 'other', a: 'a', b: 'c', label: 'Friend' },
          r3: { id: 'r3', kind: 'other', a: 'a', b: 'd', label: 'Friend' },
        },
      })
    );
    render(h(App));
    fireEvent.doubleClick(screen.getByRole('button', { name: /^Ann Lee/ }));
  });

  const unlink = (name) => {
    const button = screen.getByRole('button', { name: `Unlink: Friend · ${name} Lee` });
    button.focus();
    fireEvent.click(button);
  };

  it('each button says which link it removes', () => {
    expect(screen.getAllByRole('button', { name: /^Unlink/ }).map((b) => b.getAttribute('aria-label'))).toEqual([
      'Unlink: Friend · Bea Lee',
      'Unlink: Friend · Cy Lee',
      'Unlink: Friend · Dee Lee',
    ]);
  });

  it('focus stays in the list: the next link, then the one before, then the empty note', () => {
    // The row, not its Unlink button: holding Enter would clear the whole list.
    unlink('Bea');
    expect(document.activeElement.tagName).toBe('LI');
    expect(document.activeElement.textContent).toContain('Cy Lee');
    unlink('Dee');
    expect(document.activeElement.textContent).toContain('Cy Lee');
    unlink('Cy');
    expect(document.activeElement.textContent).toMatch(/Not linked to anyone yet/);
  });
});

describe('Escape on a phone (18)', () => {
  const panel = () => screen.queryByRole('button', { name: 'Tidy the layout' });
  const openPanel = () => fireEvent.click(screen.getByRole('button', { name: 'Open the panel' }));

  beforeEach(() => {
    window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
    render(h(App));
  });
  afterEach(() => delete window.matchMedia);

  it('closes the panel, keeps the selection, and puts focus on the button that opens it', () => {
    openPanel();
    fireEvent.click(screen.getByRole('button', { name: /^Ann Lee/ }));
    escape();
    expect(panel()).toBe(null);
    expect(canvas.props.selectedIds).toEqual(['a']);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open the panel' }));

    escape();
    expect(canvas.props.selectedIds).toEqual([]);
  });

  it('closes a menu or dialog over the panel first', () => {
    openPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Ann Lee' }));
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBe(null);
    expect(panel()).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Add person' }));
    escape();
    expect(dialogTitles()).toEqual([]);
    expect(panel()).toBeTruthy();
  });
});

describe('Add a sibling asks which kind when the parents don\'t settle it', () => {
  const birth = (a, b) => ({ id: `${a}${b}`, kind: 'parent', a, b, type: 'birth' });
  const open = (relationships) => {
    const people = Object.fromEntries(
      ['Ann', 'Bob', 'Mum', 'Dad'].map((name, i) => [name.toLowerCase(), P(name.toLowerCase(), name, 200 * i)])
    );
    window.localStorage.setItem(KEY, JSON.stringify({ version: 1, people, relationships }));
    render(h(App));
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Ann Lee' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add a sibling' }));
  };
  const question = () => screen.queryByRole('radiogroup', { name: 'How is this person related to Ann Lee?' });
  const save = () => {
    fireEvent.change(screen.getByPlaceholderText('Amara'), { target: { value: 'New' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Add person' }).at(-1));
    const { people, relationships } = JSON.parse(window.localStorage.getItem(KEY));
    const id = Object.values(people).find((p) => p.firstName === 'New').id;
    return Object.values(relationships)
      .filter((r) => r.kind === 'sibling' && [r.a, r.b].includes(id))
      .map((r) => `${r.a === id ? r.b : r.a}: ${r.type}`)
      .sort();
  };
  const step = { s: { id: 's', kind: 'sibling', a: 'ann', b: 'bob', type: 'step' } };

  it('no parents and a step sibling: Fully biological is preselected, and Bob stays a step sibling', () => {
    open(step);
    expect(question()).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Fully biological' }).getAttribute('aria-checked')).toBe('true');
    expect(save()).toEqual(['ann: full', 'bob: step']);
  });

  it('a different choice is saved', () => {
    open({});
    fireEvent.click(screen.getByRole('radio', { name: 'Other' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Kind of siblings' }), { target: { value: 'step' } });
    expect(save()).toEqual(['ann: step']);
  });

  it('is not shown when both parents are recorded, nor when adding anyone else', () => {
    open({ m: birth('mum', 'ann'), d: birth('dad', 'ann') });
    expect(question()).toBe(null);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Bob Lee' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add a child' }));
    expect(question()).toBe(null);
  });

  it('starts again from Fully biological each time the form opens, and counts as a change', () => {
    open({});
    fireEvent.click(screen.getByRole('radio', { name: 'Other' }));
    escape();
    expect(dialogTitles().length).toBe(2);
    fireEvent.click(screen.getAllByRole('button').find((b) => /discard/i.test(b.textContent)));
    expect(dialogTitles()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Ann Lee' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add a sibling' }));
    expect(screen.getByRole('radio', { name: 'Fully biological' }).getAttribute('aria-checked')).toBe('true');
  });
});

describe('duplicates with approximate years', () => {
  const add = (year) => {
    const people = { a: { ...P('a', 'Ann', 360), birthYear: '1890', birthYearApprox: true } };
    window.localStorage.setItem(KEY, JSON.stringify({ version: 1, people, relationships: {} }));
    render(h(App));
    fireEvent.click(screen.getAllByRole('button', { name: 'Add person' })[0]);
    const form = within(screen.getByRole('dialog', { name: 'Add a person' }));
    fireEvent.change(form.getByLabelText('First name'), { target: { value: 'Ann' } });
    fireEvent.change(form.getByLabelText('Last name'), { target: { value: 'Lee' } });
    fireEvent.click(form.getByRole('radio', { name: 'Female' }));
    fireEvent.change(form.getByLabelText('Year of birth'), { target: { value: year } });
    fireEvent.click(form.getByRole('button', { name: 'Add person' }));
  };

  it('asks about a close year, and says it is close', () => {
    add('1893');
    expect(dialogTitles()).toContain('You already added this person');
    expect(screen.getByText(/the same or a close year of birth/)).toBeTruthy();
  });

  it('keeps the plain wording for the same year', () => {
    add('1890');
    expect(screen.getByText(/the same name, gender and year of birth/)).toBeTruthy();
  });
});

describe('Add a child asks who the other parent is', () => {
  const partner = (id, b, status) => ({ id, kind: 'partner', a: 'ann', b, type: 'marriage', ...(status ? { status } : {}) });
  const board = () =>
    Object.fromEntries(['Ann', 'Ben', 'Cy'].map((name, i) => [name.toLowerCase(), P(name.toLowerCase(), name, 360 + 404 * i)]));
  const write = (people, rels) =>
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ version: 1, people, relationships: Object.fromEntries(rels.map((rel) => [rel.id, rel])) })
    );
  const openMenu = () => fireEvent.click(screen.getByRole('button', { name: 'Actions for Ann Lee' }));
  const menuItem = () => screen.getByRole('menuitem', { name: /^Add a child/ });
  const open = (rels, people = board()) => {
    write(people, rels);
    render(h(App));
    openMenu();
    fireEvent.click(menuItem());
  };
  const question = () => screen.queryByRole('radiogroup', { name: 'Who is the other parent?' });
  const radios = () => within(question()).getAllByRole('radio');
  const options = () => radios().map((r) => r.textContent);
  const chosen = () => radios().find((r) => r.getAttribute('aria-checked') === 'true').textContent;
  const choose = (name) => fireEvent.click(within(question()).getByRole('radio', { name }));
  const firstName = () => screen.getByLabelText('First name');
  const type = (name = 'New') => fireEvent.change(firstName(), { target: { value: name } });
  const addButton = () => screen.getAllByRole('button', { name: 'Add person' }).at(-1);
  const add = () => fireEvent.click(addButton());
  const saved = () => JSON.parse(window.localStorage.getItem(KEY));
  const named = (name) => Object.values(saved().people).filter((p) => p.firstName === name);
  const parentLinks = (id = named('New')[0].id) =>
    Object.values(saved().relationships)
      .filter((r) => r.kind === 'parent' && r.b === id)
      .map(({ a, type: kind }) => [a, kind ?? 'birth'])
      .sort();

  it('is not asked without a partner, and the child gets the one parent', () => {
    open([]);
    expect(question()).toBe(null);
    type();
    add();
    expect(parentLinks()).toEqual([['ann', 'birth']]);
  });

  it('starts on the current partner, with exes and Not recorded after them', () => {
    open([partner('r1', 'cy', 'divorced'), partner('r2', 'ben', 'together')]);
    expect(options()).toEqual(['Ben Lee · Current partner', 'Cy Lee · Divorced', 'Not recorded']);
    expect(chosen()).toBe('Ben Lee · Current partner');
    type();
    add();
    expect(parentLinks()).toEqual([['ann', 'birth'], ['ben', 'birth']]);
  });

  it('a partner with no status recorded is labelled Current partner', () => {
    open([partner('r1', 'ben')]);
    expect(options()).toEqual(['Ben Lee · Current partner', 'Not recorded']);
  });

  it('an ex can be chosen: both are birth parents, and the card lands between them, in one undo step', () => {
    open([partner('r1', 'cy', 'divorced'), partner('r2', 'ben', 'together')]);
    choose('Cy Lee · Divorced');
    type();
    add();
    expect(parentLinks()).toEqual([['ann', 'birth'], ['cy', 'birth']]);
    // Ann is at 360 and Cy at 1168.
    expect(named('New')[0].position.x).toBe(764);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(Object.keys(saved().people).sort()).toEqual(['ann', 'ben', 'cy']);
    expect(Object.keys(saved().relationships).sort()).toEqual(['r1', 'r2']);
  });

  it('with only an ex, starts on Not recorded and lands under the person', () => {
    open([partner('r1', 'ben', 'divorced')]);
    expect(chosen()).toBe('Not recorded');
    type();
    add();
    expect(parentLinks()).toEqual([['ann', 'birth']]);
    expect(named('New')[0].position.x).toBe(360);
  });

  it('someone divorced then remarried is listed once, as current', () => {
    open([partner('r1', 'ben', 'divorced'), partner('r2', 'ben', 'together')]);
    expect(options()).toEqual(['Ben Lee · Current partner', 'Not recorded']);
    expect(chosen()).toBe('Ben Lee · Current partner');
  });

  it('two partners with the same name get their years of birth', () => {
    const people = board();
    people.cy = { ...people.cy, firstName: 'Ben', birthYear: '1950', birthYearApprox: true };
    open([partner('r1', 'ben', 'together'), partner('r2', 'cy', 'divorced')], people);
    expect(options()).toEqual(['Ben Lee · Current partner', 'Ben Lee (b. c. 1950) · Divorced', 'Not recorded']);
  });

  it('is one Tab stop, and the arrow keys choose', () => {
    open([partner('r1', 'ben', 'together'), partner('r2', 'cy', 'divorced')]);
    expect(radios().map((r) => r.tabIndex)).toEqual([0, -1, -1]);
    radios()[0].focus();
    fireEvent.keyDown(radios()[0], { key: 'ArrowDown' });
    expect(chosen()).toBe('Cy Lee · Divorced');
    expect(document.activeElement).toBe(radios()[1]);
  });

  it('describes what the answer does', () => {
    open([partner('r1', 'ben', 'together')]);
    const note = () => document.getElementById(question().getAttribute('aria-describedby')).textContent;
    expect(note()).toMatch(/linked to Ann Lee and Ben Lee as their birth child.*edit that link/);
    choose('Not recorded');
    expect(note()).toMatch(/linked to Ann Lee only/);
  });

  it.each([
    ['a current partner', [partner('r1', 'ben', 'together')], 'Add a childLinked to Ben Lee too, unless you change it.'],
    ['only an ex', [partner('r1', 'ben', 'divorced')], 'Add a childYou can choose the other parent.'],
    ['no partner', [], 'Add a child'],
  ])('the menu says what to expect with %s', (_, rels, text) => {
    write(board(), rels);
    render(h(App));
    openMenu();
    expect(menuItem().textContent).toBe(text);
  });

  it('a changed answer is asked about before closing, and is not remembered', () => {
    open([partner('r1', 'ben', 'together')]);
    choose('Not recorded');
    escape();
    expect(dialogTitles()).toEqual(['Add a person', 'Discard your changes?']);
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    openMenu();
    fireEvent.click(menuItem());
    expect(chosen()).toBe('Ben Lee · Current partner');
    escape();
    expect(dialogTitles()).toEqual([]);
  });

  // Fills the form in to match someone already on the board, and presses Add.
  const addTwin = () => {
    type('Twin');
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Lee' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Female' }));
    add();
    expect(dialogTitles()).toContain('You already added this person');
  };
  const withTwin = (people) => ({ ...people, twin: P('twin', 'Twin', 1572) });
  const addAnyway = () => fireEvent.click(screen.getByRole('button', { name: 'Add anyway' }));

  it('the answer is kept through the duplicate question', () => {
    open([partner('r1', 'ben', 'divorced')], withTwin(board()));
    choose('Ben Lee · Divorced');
    addTwin();
    addAnyway();
    const added = named('Twin').find((p) => p.id !== 'twin');
    expect(parentLinks(added.id)).toEqual([['ann', 'birth'], ['ben', 'birth']]);
  });

  describe('when another tab changes the board while the form is open', () => {
    const rels = [partner('r1', 'ben', 'together'), partner('r2', 'cy', 'divorced')];
    const without = (id) => {
      const people = board();
      delete people[id];
      return people;
    };
    const fromOtherTab = (people, links) => {
      write(people, links);
      act(() => void window.dispatchEvent(new StorageEvent('storage', { key: KEY })));
    };

    it('a chosen partner who is gone turns into Not recorded, never someone else, and the form says so', () => {
      open(rels);
      type();
      fromOtherTab(without('ben'), [rels[1]]);
      expect(options()).toEqual(['Cy Lee · Divorced', 'Not recorded']);
      expect(chosen()).toBe('Not recorded');
      expect(screen.getByText(/partner you had chosen is no longer/)).toBeTruthy();
      add();
      expect(parentLinks()).toEqual([['ann', 'birth']]);
    });

    it.each([['with partners', rels], ['with none', []]])(
      'if the person themselves is deleted (%s), the form says so, keeps what was typed and adds nobody',
      (_, links) => {
        open(links);
        type();
        fromOtherTab(without('ann'), []);
        expect(dialogTitles()).toEqual(['Add a person']);
        const form = within(screen.getByRole('dialog', { name: 'Add a person' }));
        expect(form.getByRole('alert').textContent).toMatch(/Ann Lee is no longer on the board/);
        expect(firstName().value).toBe('New');
        expect(addButton().disabled).toBe(true);
        act(() => firstName().form.requestSubmit());
        expect(named('New')).toEqual([]);
        expect(firstName().value).toBe('New');
      }
    );

    it('bringing them back lets the child be added, with the answer as it was', () => {
      open(rels);
      choose('Cy Lee · Divorced');
      type();
      fromOtherTab(without('ann'), []);
      fromOtherTab(board(), rels);
      expect(screen.queryByText(/Ann Lee is no longer on the board/)).toBe(null);
      expect(chosen()).toBe('Cy Lee · Divorced');
      add();
      expect(parentLinks()).toEqual([['ann', 'birth'], ['cy', 'birth']]);
    });

    it.each([
      ['the person', 'ann', /Ann Lee is no longer on the board/],
      ['the chosen partner', 'ben', /partner you had chosen is no longer/],
    ])('%s going while the duplicate question is open adds nobody, and keeps the form', (_, id, message) => {
      open(rels, withTwin(board()));
      addTwin();
      fromOtherTab(withTwin(without(id)), []);
      addAnyway();
      expect(named('Twin').length).toBe(1);
      expect(dialogTitles()).toEqual(['Add a person']);
      expect(firstName().value).toBe('Twin');
      expect(screen.getAllByText(message).length).toBeGreaterThan(0);
    });
  });
});

describe('adding a parent or sibling of someone another tab deletes', () => {
  const write = (people, relationships = {}) =>
    window.localStorage.setItem(KEY, JSON.stringify({ version: 1, people, relationships }));
  const fromOtherTab = (people, relationships) => {
    write(people, relationships);
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: KEY })));
  };
  const ann = P('ann', 'Ann', 360);
  const bea = P('bea', 'Bea', 764);
  const mum = P('mum', 'Mum', 1168);
  const open = (kind, people = { ann, bea }, relationships = {}) => {
    write(people, relationships);
    render(h(App));
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Ann Lee' }));
    fireEvent.click(screen.getByRole('menuitem', { name: `Add a ${kind}` }));
  };
  const form = () => within(screen.getByRole('dialog', { name: 'Add a person' }));
  const firstName = () => form().getByLabelText('First name');
  const type = (value) => fireEvent.change(firstName(), { target: { value } });
  const addButton = () => form().getByRole('button', { name: 'Add person' });
  const saved = () => JSON.parse(window.localStorage.getItem(KEY));
  const named = (name) => Object.values(saved().people).filter((p) => p.firstName === name);
  const linksOfNew = () => {
    const [{ id }] = named('New');
    return Object.values(saved().relationships)
      .filter((r) => r.a === id || r.b === id)
      .map((r) => [r.kind, r.a === id ? 'new' : r.a, r.b === id ? 'new' : r.b, r.type]);
  };
  const siblingQuestion = () => form().queryByText(/How is this person related to/);

  describe.each([
    ['parent', [['parent', 'new', 'ann', undefined]]],
    ['sibling', [['sibling', 'ann', 'new', 'full']]],
  ])('%s', (kind, links) => {
    it('says so, keeps what was typed and adds nobody', () => {
      open(kind);
      type('New');
      fromOtherTab({ bea });
      const message = form().getByRole('alert').textContent;
      expect(message).toMatch(new RegExp(`Ann Lee is no longer on the board, so this ${kind} can't be added`));
      expect(message).toMatch(/press Undo there to bring them back, then add the/);
      expect(firstName().value).toBe('New');
      expect(addButton().disabled).toBe(true);
      act(() => firstName().form.requestSubmit());
      expect(named('New')).toEqual([]);
      expect(firstName().value).toBe('New');
    });

    it('can be saved, with the link, once they are back', () => {
      open(kind);
      type('New');
      fromOtherTab({ bea });
      fromOtherTab({ ann, bea });
      expect(form().queryByRole('alert')).toBe(null);
      fireEvent.click(addButton());
      expect(linksOfNew()).toEqual(links);
    });

    it('adds nobody if they go while the duplicate question is open', () => {
      open(kind);
      type('Bea');
      fireEvent.change(form().getByLabelText('Last name'), { target: { value: 'Lee' } });
      fireEvent.click(form().getByRole('radio', { name: 'Female' }));
      fireEvent.click(addButton());
      fromOtherTab({ bea });
      fireEvent.click(screen.getByRole('button', { name: 'Add anyway' }));
      expect(named('Bea').length).toBe(1);
      expect(dialogTitles()).toEqual(['Add a person']);
      expect(firstName().value).toBe('Bea');
      expect(screen.getByText(new RegExp(`so the ${kind} wasn't added`))).toBeTruthy();
    });
  });

  it('the kind of sibling is hidden while they are gone, and comes back as it was', () => {
    open('sibling');
    fireEvent.click(form().getByRole('radio', { name: 'Other' }));
    type('New');
    fromOtherTab({ bea });
    expect(siblingQuestion()).toBe(null);
    fromOtherTab({ ann, bea });
    expect(siblingQuestion()).toBeTruthy();
    fireEvent.click(addButton());
    expect(linksOfNew()).toEqual([['sibling', 'ann', 'new', 'half']]);
  });

  it('a kind of sibling that was never asked is not asked about someone gone', () => {
    const birth = (id, a) => ({ id, kind: 'parent', a, b: 'ann', type: 'birth' });
    open('sibling', { ann, bea, mum }, { r1: birth('r1', 'mum'), r2: birth('r2', 'bea') });
    expect(siblingQuestion()).toBe(null);
    fromOtherTab({ bea, mum });
    expect(siblingQuestion()).toBe(null);
  });

  it('a changed kind of sibling still counts as unsaved while they are gone', () => {
    open('sibling');
    fireEvent.click(form().getByRole('radio', { name: 'Other' }));
    fromOtherTab({ bea });
    escape();
    expect(dialogTitles()).toEqual(['Add a person', 'Discard your changes?']);
  });

  it('adding someone unrelated is never blocked', () => {
    write({ ann, bea });
    render(h(App));
    fireEvent.click(screen.getAllByRole('button', { name: 'Add person' })[0]);
    type('New');
    fromOtherTab({ bea });
    expect(form().queryByRole('alert')).toBe(null);
    fireEvent.click(addButton());
    expect(named('New').length).toBe(1);
  });
});
