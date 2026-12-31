// @vitest-environment jsdom
//
// The whole App with Drive sync switched on, against a fake Google. Only the
// board is stubbed (jsdom can't draw a canvas).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement as h } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { installFakeGoogle, treeOf } from './testing/fakeGoogle';

vi.mock('./utils/driveConfig', async () => ({
  ...(await vi.importActual('./utils/driveConfig')),
  isConfigured: () => true,
}));
const canvas = vi.hoisted(() => ({ props: null }));
vi.mock('./components/Canvas', () => ({
  default: (props) => {
    canvas.props = props;
    return null;
  },
}));

import App from './App';

const QUESTION = 'Different tree on Google Drive';
const button = (name) => screen.getByRole('button', { name });
const press = (name) => act(async () => fireEvent.click(button(name)));
const dialogs = () => screen.queryAllByRole('dialog').map((d) => d.getAttribute('aria-label'));
const onBoard = () => Object.values(canvas.props.people).map((p) => p.firstName).sort();

let google;
beforeEach(async () => {
  window.localStorage.clear();
  window.localStorage.setItem('family-tree/graph/v1', JSON.stringify({ version: 1, ...treeOf('Mine') }));
  google = installFakeGoogle();
  google.saveFromElsewhere(treeOf('Drive'));
  render(h(App));
  await press(/^Sign in with Google/);
  expect(dialogs()).toEqual([QUESTION]);
});
afterEach(() => {
  cleanup();
  google.uninstall();
});

describe('the Drive conflict question', () => {
  it.each([
    ['Escape', () => fireEvent.keyDown(window, { key: 'Escape' })],
    ['the ×', () => fireEvent.click(button('Close'))],
    ['a click outside', () => fireEvent.mouseDown(screen.getByRole('dialog').parentElement)],
    ['Decide later', () => fireEvent.click(button('Decide later'))],
  ])('%s decides nothing: both trees stay, and the panel offers the question again', async (_, dismiss) => {
    await act(async () => dismiss());
    expect(dialogs()).toEqual([]);
    expect(google.count('upload')).toBe(0);
    expect(google.names()).toEqual(['Drive']);
    expect(onBoard()).toEqual(['Mine']);

    await press('Choose which tree to keep');
    expect(dialogs()).toEqual([QUESTION]);
    await press('Keep this device');
    expect(google.names()).toEqual(['Mine']);
  });

  it('starts on Decide later, so a stray Enter or Space replaces nothing', () => {
    expect(document.activeElement).toBe(button('Decide later'));
  });

  it("after Keep this device, Drive's version is among the backups and can be opened", async () => {
    await press('Keep this device');
    await press('Open the tree that was on Google Drive');
    await press('Open the copy');
    expect(onBoard()).toEqual(['Drive']);
  });

  it('can sign out instead of choosing', async () => {
    await press('Decide later');
    await press('Sign out');
    expect(button(/^Sign in with Google/)).toBeTruthy();
    expect(google.names()).toEqual(['Drive']);
  });
});
