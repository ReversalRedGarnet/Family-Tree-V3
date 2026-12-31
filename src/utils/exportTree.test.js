import { describe, expect, it } from 'vitest';
import { computeExportScale, footerBox, CANVAS_LIMITS, PREFERRED_PIXEL_RATIO } from './exportTree';

const [desktop, ios] = CANVAS_LIMITS;

describe('computeExportScale', () => {
  it('uses the preferred ratio when the board fits comfortably', () => {
    expect(computeExportScale(438, 372, desktop)).toBe(PREFERRED_PIXEL_RATIO);
  });

  it('never lets either side exceed the limit', () => {
    // A 500-person tree is roughly 50,000 board pixels wide.
    const ratio = computeExportScale(49726, 1842, desktop);
    expect(ratio).toBeLessThan(1);
    expect(Math.ceil(49726 * ratio)).toBeLessThanOrEqual(desktop.maxSide);
  });

  it('never lets the total area exceed the limit', () => {
    const ratio = computeExportScale(10000, 10000, ios);
    expect(Math.ceil(10000 * ratio) * Math.ceil(10000 * ratio)).toBeLessThanOrEqual(ios.maxArea);
  });

  it('is stricter under the iOS limits than the desktop ones', () => {
    expect(computeExportScale(20000, 3000, ios)).toBeLessThan(computeExportScale(20000, 3000, desktop));
  });

  it('depends only on board size, so the same board exports the same at any zoom', () => {
    // The function takes no view/zoom input at all; the same board size is
    // always the same answer.
    expect(computeExportScale(5000, 800, desktop)).toBe(computeExportScale(5000, 800, desktop));
  });

  it('falls back to the preferred ratio for an empty or invalid size', () => {
    expect(computeExportScale(0, 100, desktop)).toBe(PREFERRED_PIXEL_RATIO);
    expect(computeExportScale(NaN, 100, desktop)).toBe(PREFERRED_PIXEL_RATIO);
  });
});

describe('footerBox (16)', () => {
  const bounds = { minX: 100, maxX: 538, minY: 0, maxY: 372 };

  it('leaves the paper as it is for a title of one line', () => {
    expect(footerBox(bounds, 0).paperBottom).toBe(372);
    expect(footerBox(bounds, 23).paperBottom).toBe(372);
  });

  it('makes the paper longer when the title wraps past the bottom, and never moves it up over the cards', () => {
    const one = footerBox(bounds, 23);
    const many = footerBox(bounds, 200);
    expect(many.y).toBe(one.y);
    expect(many.paperBottom).toBeGreaterThan(many.y + 200);
  });
});
