import { describe, expect, it } from 'vitest';
import { linksOf } from './links';
import { partnersOf } from './generations';
import { reflowAll } from './layout';
import { collectTreeWarnings } from './validation';

const rel = (id, kind, a, b, extra = {}) => ({ id, kind, a, b, ...extra });

describe('linksOf', () => {
  it('gives both ends of a link, in the order the links were added', () => {
    const relationships = {
      one: rel('one', 'partner', 'ann', 'bea'),
      two: rel('two', 'parent', 'ann', 'cy'),
      three: rel('three', 'sibling', 'dee', 'ann'),
    };
    expect(linksOf('ann', relationships).map((r) => r.id)).toEqual(['one', 'two', 'three']);
    expect(linksOf('cy', relationships).map((r) => r.id)).toEqual(['two']);
    expect(linksOf('nobody', relationships)).toEqual([]);
  });

  it('answers for the tree it is asked about: an edit is a new tree, and undo is the old one', () => {
    const before = { one: rel('one', 'partner', 'ann', 'bea', { status: 'divorced' }) };
    expect(partnersOf('ann', before)).toEqual(['bea']);
    const after = { ...before, two: rel('two', 'partner', 'ann', 'cy') };
    expect(partnersOf('ann', after)).toEqual(['bea', 'cy']);
    expect(partnersOf('ann', before)).toEqual(['bea']);
  });
});

// Counts instead of timing, so it can't fail on a slow machine: what made big
// trees slow was reading the whole list of links again for every person.
describe('a big tree reads the list of links a few times, not once per person (20)', () => {
  function countedTree(couples) {
    const people = {};
    const links = {};
    const add = (id) => {
      people[id] = { id, firstName: id, lastName: 'Lee', birthYear: '', deathYear: '', living: true, position: { x: 0, y: 0 } };
    };
    for (let i = 0; i < couples; i += 1) {
      [`a${i}`, `b${i}`, `c${i}`].forEach(add);
      links[`p${i}`] = rel(`p${i}`, 'partner', `a${i}`, `b${i}`);
      links[`m${i}`] = rel(`m${i}`, 'parent', `a${i}`, `c${i}`);
      links[`f${i}`] = rel(`f${i}`, 'parent', `b${i}`, `c${i}`);
    }
    const seen = { lists: 0 };
    const relationships = new Proxy(links, {
      ownKeys(target) {
        seen.lists += 1;
        return Reflect.ownKeys(target);
      },
    });
    return { people, relationships, seen };
  }

  it('for Tidy', () => {
    const { seen, ...graph } = countedTree(40);
    reflowAll(graph);
    expect(seen.lists).toBeLessThan(10);
  });

  it('for the warnings', () => {
    const { seen, people, relationships } = countedTree(40);
    collectTreeWarnings(people, relationships);
    expect(seen.lists).toBeLessThan(10);
  });
});
