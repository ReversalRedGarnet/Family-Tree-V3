import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('the browser tab icon (L19)', () => {
  it('index.html links an icon that exists, by a path that follows the base path', () => {
    const html = readFileSync('index.html', 'utf8');
    const href = html.match(/<link rel="icon"[^>]*href="([^"]+)"/)?.[1];
    // Vite puts the base path in front of a root-relative path when it
    // builds, so the same line works at / and at /<repo-name>/.
    expect(href).toMatch(/^\/[^/]/);
    expect(existsSync(`public${href}`)).toBe(true);
  });
});
