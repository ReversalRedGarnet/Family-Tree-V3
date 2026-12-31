// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement as h } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import ExportModal from './ExportModal';

afterEach(cleanup);

function open(props = {}) {
  const onExportPng = vi.fn();
  render(h(ExportModal, { open: true, busy: false, onExportPng, onExportPdf: () => {}, onCancel: () => {}, ...props }));
  return onExportPng;
}

describe('the exported file is named after the family, in any script (17)', () => {
  it.each([
    ['the Okafor family', 'the-okafor-family-family-tree'],
    ['Иванов', 'иванов-family-tree'],
    ['山田', '山田-family-tree'],
    ['김 가족', '김-가족-family-tree'],
    // Vowel signs are marks, not letters; dropping them breaks the word.
    ['शर्मा', 'शर्मा-family-tree'],
    ['José Núñez', 'josé-núñez-family-tree'],
    // Typed as e + a combining accent, as macOS does: the same file name.
    ['Jose\u0301', 'josé-family-tree'],
    ['  a/b\\c: "d"?  ', 'a-b-c-d-family-tree'],
    ['🌳', 'family-tree'],
    ['\u2764\uFE0F', 'family-tree'], // a heart, with its invisible emoji marker
    ['', 'family-tree'],
  ])('%s → %s', (name, fileName) => {
    const onExportPng = open();
    fireEvent.change(screen.getByPlaceholderText('the Okafor family'), { target: { value: name } });
    fireEvent.click(screen.getByRole('button', { name: 'Save PNG' }));
    expect(onExportPng.mock.calls[0][0].fileName).toBe(fileName);
  });
});
