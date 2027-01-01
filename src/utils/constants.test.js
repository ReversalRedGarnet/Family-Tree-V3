import { describe, expect, it } from 'vitest';
import { CARD_BAND_HEIGHT, CARD_HEIGHT, CARD_SUB_FONT_SIZE, CARD_WIDTH, memorialBand } from './constants';

// How wide a circle card is at the bottom edge of the band's text.
const roomAtTextBottom = ({ textY }) => {
  const y = textY + CARD_SUB_FONT_SIZE;
  return CARD_WIDTH * Math.sqrt(1 - (y / (CARD_HEIGHT / 2)) ** 2);
};

describe('memorialBand', () => {
  it("has room on a circle for '✝  c. 1890 – c. 1950' (at most 94px in either look's font)", () => {
    expect(roomAtTextBottom(memorialBand(true, true))).toBeGreaterThan(94);
  });

  it('leaves every other card as it was', () => {
    const top = CARD_HEIGHT / 2 - CARD_BAND_HEIGHT;
    expect(memorialBand(true, false)).toEqual({ height: CARD_BAND_HEIGHT, textY: top + 3.5 });
    expect(memorialBand(false, false)).toEqual({ height: CARD_BAND_HEIGHT, textY: top + 5 });
    expect(memorialBand(false, true)).toEqual({ height: CARD_BAND_HEIGHT, textY: top + 5 });
  });
});
