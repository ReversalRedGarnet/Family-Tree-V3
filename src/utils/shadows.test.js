import { describe, expect, it } from 'vitest';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import config from '../../tailwind.config.js';

// A colour and a shadow with the same name both claim `shadow-<name>`, and
// the colour wins: `shadow-card` came out white, so it couldn't be seen.
describe('box shadows (F12)', () => {
  it.each(Object.keys(config.theme.extend.boxShadow))('shadow-%s draws its own shadow, not a colour', async (name) => {
    const { css } = await postcss([
      tailwindcss({ ...config, content: [{ raw: `<i class="shadow-${name}">` }] }),
    ]).process('@tailwind utilities;', { from: undefined });
    expect(css).toContain('rgba(16,58,68');
    expect(css).not.toContain('--tw-shadow-color:');
  });
});
