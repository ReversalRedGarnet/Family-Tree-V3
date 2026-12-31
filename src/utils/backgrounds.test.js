import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import config from '../../tailwind.config.js';

// Tailwind says nothing about a colour it doesn't know; it just draws
// nothing. The "Synced to Drive" dot was invisible that way (bg-sage).
const files = readdirSync('src', { recursive: true }).filter((name) => name.endsWith('.jsx'));
const used = [...new Set(files.flatMap((name) => readFileSync(`src/${name}`, 'utf8').match(/\bbg-[a-z][\w/-]*/g) || []))];

describe('background colours', () => {
  it('every one the app uses exists', async () => {
    expect(used).toContain('bg-sage');
    const { root } = await postcss([
      tailwindcss({ ...config, content: [{ raw: `<i class="${used.join(' ')}">` }] }),
    ]).process('@tailwind utilities;', { from: undefined });
    const drawn = new Set();
    root.walkRules((rule) => drawn.add(rule.selector.replace(/\\/g, '').slice(1)));
    expect(used.filter((name) => !drawn.has(name))).toEqual([]);
  });
});
