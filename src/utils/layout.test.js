import { describe, it, expect } from 'vitest';
import { findNearestFreeX, slotX, nearestSlotIndex, placeCard, idealX, autoLayout, reflowAll, settleDroppedX, rowY } from './layout';
import { ORIGIN_X, SLOT_STEP, CARD_WIDTH, DROP_CLEARANCE } from './constants';
import { planSiblingMerge } from './generations';
import { validateRelationship } from './validation';

describe('slotX / nearestSlotIndex', () => {
  it('round-trips a slot index through slotX and back', () => {
    for (const index of [-3, -1, 0, 1, 4]) {
      expect(nearestSlotIndex(slotX(index))).toBe(index);
    }
  });

  it('rounds an off-lattice x to its nearest slot index', () => {
    expect(nearestSlotIndex(ORIGIN_X + SLOT_STEP * 1.4)).toBe(1);
    expect(nearestSlotIndex(ORIGIN_X + SLOT_STEP * 1.6)).toBe(2);
  });
});

describe('findNearestFreeX', () => {
  it('returns the desired slot itself when nothing occupies it', () => {
    expect(findNearestFreeX([], 0)).toBe(slotX(0));
  });

  it('searches outward and picks the nearer side when the desired slot is taken', () => {
    const obstacles = [slotX(0)];
    // Slot 0 is taken; -1 and 1 are equidistant, and with an empty board
    // (no other obstacles) the tie-break falls to whichever half is
    // emptier -- here neither side has anyone, so it's a genuine dead
    // heat resolved by the leftCount/rightCount check.
    const result = findNearestFreeX(obstacles, 0);
    expect([slotX(-1), slotX(1)]).toContain(result);
  });

  it('pulls a fill-in toward the centre line rather than extending the row further out', () => {
    // Row has spread two slots to the right (1 and 2 occupied); the next
    // desired slot is 2 again (collision), so it should backfill slot 1's
    // neighbour... more directly: wanting slot 1 with 0 free and 2 taken
    // should prefer slot 0 (toward centre) over slot 2's far side.
    const obstacles = [slotX(1), slotX(2)];
    const result = findNearestFreeX(obstacles, 1);
    // Nearest free slots to index 1 are 0 (distance 1) and... 2 is taken,
    // 3 is distance 2 away, so 0 wins outright regardless of centring.
    expect(result).toBe(slotX(0));
  });

  it('given a genuine tie between two candidates, prefers the side with fewer existing obstacles', () => {
    // Desired slot 0 is taken. Left side (negative) already has one card
    // beyond the tie candidates; right side is empty. The row should fill
    // in on the emptier (right) side.
    const obstacles = [slotX(0), slotX(-3)];
    const result = findNearestFreeX(obstacles, 0);
    expect(result).toBe(slotX(1));
  });

  it('never returns a slot that collides with an existing obstacle', () => {
    const obstacles = [slotX(-1), slotX(0), slotX(1), slotX(2)];
    const result = findNearestFreeX(obstacles, 0);
    const minGapSlots = obstacles.every((ox) => Math.abs(ox - result) >= SLOT_STEP - 1);
    expect(minGapSlots).toBe(true);
  });

  it('terminates and returns a real number for a densely packed row', () => {
    const obstacles = Array.from({ length: 20 }, (_, i) => slotX(i - 10));
    const result = findNearestFreeX(obstacles, 0);
    expect(Number.isFinite(result)).toBe(true);
    expect(obstacles.every((ox) => Math.abs(ox - result) >= 1)).toBe(true);
  });
});

describe('idealX', () => {
  const people = {
    a: { position: { x: 100 } },
    b: { position: { x: 300 } },
  };

  it('uses an explicit x over anything else', () => {
    expect(idealX(people, { anchorIds: ['a', 'b'], x: 999 })).toBe(999);
  });

  it('averages the anchors when no explicit x is given', () => {
    expect(idealX(people, { anchorIds: ['a', 'b'] })).toBe(200);
  });

  it('falls back to the board centre with no anchors and no x', () => {
    expect(idealX(people, {})).toBe(ORIGIN_X);
  });

  it('ignores an anchor with no recorded position', () => {
    expect(idealX(people, { anchorIds: ['a', 'ghost'] })).toBe(100);
  });
});

describe('placeCard', () => {
  it('places a lone new card at the board centre', () => {
    const people = { a: { id: 'a', position: { x: ORIGIN_X } } };
    const generation = { a: 0 };
    const x = placeCard(people, generation, { id: 'a', anchorIds: [] });
    expect(x).toBe(ORIGIN_X);
  });

  it('does not collide with another card already in the same row', () => {
    const people = {
      existing: { id: 'existing', position: { x: ORIGIN_X } },
      newcomer: { id: 'newcomer', position: { x: ORIGIN_X } },
    };
    const generation = { existing: 0, newcomer: 0 };
    const x = placeCard(people, generation, { id: 'newcomer', anchorIds: [] });
    expect(x).not.toBe(ORIGIN_X);
  });

  it('ignores obstacles in a different generation row', () => {
    const people = {
      elsewhere: { id: 'elsewhere', position: { x: ORIGIN_X } },
      newcomer: { id: 'newcomer', position: { x: ORIGIN_X } },
    };
    const generation = { elsewhere: 1, newcomer: 0 };
    const x = placeCard(people, generation, { id: 'newcomer', anchorIds: [] });
    expect(x).toBe(ORIGIN_X);
  });
});

describe('autoLayout', () => {
  it('gives a brand-new single person a position at the board centre', () => {
    const graph = { people: { a: { id: 'a' } }, relationships: {} };
    const result = autoLayout(graph, { newId: 'a', anchorIds: [] });
    expect(result.people.a.position.x).toBe(ORIGIN_X);
  });

  it('resolves a collision deterministically regardless of object key order', () => {
    // Two people with the exact same rounded x in the same row -- the
    // exact bug class the header comment calls out: a tolerance-window
    // comparator could give a different order depending on engine pivot
    // choice, a rounded-key comparator can't.
    const graphA = {
      people: {
        a: { id: 'a', position: { x: 500.1, y: 0 } },
        b: { id: 'b', position: { x: 500.4, y: 0 } },
      },
      relationships: {},
    };
    const graphB = {
      people: {
        b: { id: 'b', position: { x: 500.4, y: 0 } },
        a: { id: 'a', position: { x: 500.1, y: 0 } },
      },
      relationships: {},
    };

    const resultA = autoLayout(graphA);
    const resultB = autoLayout(graphB);

    expect(resultA.people.a.position.x).toBe(resultB.people.a.position.x);
    expect(resultA.people.b.position.x).toBe(resultB.people.b.position.x);
    // And the two no longer collide.
    expect(resultA.people.a.position.x).not.toBe(resultA.people.b.position.x);
  });

  it('leaves a hand-placed card exactly where it was dragged, moving only the lower-priority one', () => {
    const graph = {
      people: {
        dragged: { id: 'dragged', placed: true, placedGen: 0, position: { x: ORIGIN_X, y: 0 } },
        auto: { id: 'auto', placed: false, position: { x: ORIGIN_X, y: 0 } },
      },
      relationships: {},
    };
    const result = autoLayout(graph);
    expect(result.people.dragged.position.x).toBe(ORIGIN_X);
    expect(result.people.auto.position.x).not.toBe(ORIGIN_X);
  });

  it('keeps a child near the midpoint of its two parents', () => {
    const graph = {
      people: {
        mom: { id: 'mom', placed: true, placedGen: 0, position: { x: 100, y: 0 } },
        dad: { id: 'dad', placed: true, placedGen: 0, position: { x: 300, y: 0 } },
        kid: { id: 'kid' },
      },
      relationships: {
        r1: { kind: 'parent', a: 'mom', b: 'kid' },
        r2: { kind: 'parent', a: 'dad', b: 'kid' },
      },
    };
    const result = autoLayout(graph, { newId: 'kid', anchorIds: ['mom', 'dad'] });
    // Snapped to the nearest free lattice slot, not the exact midpoint.
    expect(Math.abs(result.people.kid.position.x - 200)).toBeLessThanOrEqual(SLOT_STEP / 2);
  });
});

describe('reflowAll', () => {
  it('returns an empty people map for an empty graph', () => {
    const result = reflowAll({ people: {}, relationships: {} });
    expect(result.people).toEqual({});
  });

  it('centres a lone couple on the board centre line', () => {
    const graph = {
      people: {
        a: { id: 'a', position: { x: 900, y: 0 } },
        b: { id: 'b', position: { x: 950, y: 0 } },
      },
      relationships: { r1: { kind: 'partner', a: 'a', b: 'b' } },
    };
    const result = reflowAll(graph);
    const mid = (result.people.a.position.x + result.people.b.position.x) / 2;
    // Even pair sits half a slot right of centre per the module's own
    // convention -- within one slot step of ORIGIN_X either way.
    expect(Math.abs(mid - ORIGIN_X)).toBeLessThan(SLOT_STEP);
  });

  it('centres a child cluster under the midpoint of its own parents', () => {
    const graph = {
      people: {
        mom: { id: 'mom', position: { x: 0, y: 0 } },
        dad: { id: 'dad', position: { x: 500, y: 0 } },
        kid1: { id: 'kid1', position: { x: 0, y: 0 } },
        kid2: { id: 'kid2', position: { x: 0, y: 0 } },
      },
      relationships: {
        r1: { kind: 'partner', a: 'mom', b: 'dad' },
        r2: { kind: 'parent', a: 'mom', b: 'kid1' },
        r3: { kind: 'parent', a: 'dad', b: 'kid1' },
        r4: { kind: 'parent', a: 'mom', b: 'kid2' },
        r5: { kind: 'parent', a: 'dad', b: 'kid2' },
      },
    };
    const result = reflowAll(graph);
    const parentMid = (result.people.mom.position.x + result.people.dad.position.x) / 2;
    const childMid = (result.people.kid1.position.x + result.people.kid2.position.x) / 2;
    // Both siblings straddle their parents' midpoint (within one slot,
    // since an even pair lands half a slot off centre).
    expect(Math.abs(childMid - parentMid)).toBeLessThanOrEqual(SLOT_STEP);
  });

  it('separates two unrelated root couples into two distinct clusters, not one pooled block', () => {
    const graph = {
      people: {
        a1: { id: 'a1', position: { x: 0, y: 0 } },
        a2: { id: 'a2', position: { x: 0, y: 0 } },
        b1: { id: 'b1', position: { x: 0, y: 0 } },
        b2: { id: 'b2', position: { x: 0, y: 0 } },
      },
      relationships: {
        r1: { kind: 'partner', a: 'a1', b: 'a2' },
        r2: { kind: 'partner', a: 'b1', b: 'b2' },
      },
    };
    const result = reflowAll(graph);
    const aMid = (result.people.a1.position.x + result.people.a2.position.x) / 2;
    const bMid = (result.people.b1.position.x + result.people.b2.position.x) / 2;
    expect(aMid).not.toBe(bMid);
    // Each couple's own two members should sit closer to each other than
    // to the other couple.
    const aSpread = Math.abs(result.people.a1.position.x - result.people.a2.position.x);
    const crossSpread = Math.abs(result.people.a1.position.x - result.people.b1.position.x);
    expect(aSpread).toBeLessThan(crossSpread);
  });

  it('is idempotent: running Tidy twice in a row does not reshuffle anyone', () => {
    const graph = {
      people: {
        mom: { id: 'mom', position: { x: 40, y: 0 } },
        dad: { id: 'dad', position: { x: 900, y: 0 } },
        kid1: { id: 'kid1', position: { x: 0, y: 0 } },
        kid2: { id: 'kid2', position: { x: 0, y: 0 } },
        gc: { id: 'gc', position: { x: 0, y: 0 } },
      },
      relationships: {
        r1: { kind: 'partner', a: 'mom', b: 'dad' },
        r2: { kind: 'parent', a: 'mom', b: 'kid1' },
        r3: { kind: 'parent', a: 'dad', b: 'kid1' },
        r4: { kind: 'parent', a: 'mom', b: 'kid2' },
        r5: { kind: 'parent', a: 'dad', b: 'kid2' },
        r6: { kind: 'parent', a: 'kid1', b: 'gc' },
      },
    };
    const once = reflowAll(graph);
    const twice = reflowAll(once);
    Object.keys(once.people).forEach((id) => {
      expect(twice.people[id].position.x).toBe(once.people[id].position.x);
      expect(twice.people[id].position.y).toBe(once.people[id].position.y);
    });
  });

  it('reserves more room under a branch with more descendants, widening the gap to its childless sibling', () => {
    // gp couple -> two children, one (busy) with five kids of their own,
    // the other (quiet) with none. Extra floaters in gen 0 make it the
    // widest generation (the anchor), so busy/quiet and their row below
    // it are laid out through the reserving pass (layoutReservedRow),
    // which is what actually accounts for a branch's own descendants --
    // the mirror pass used for rows ABOVE the anchor deliberately does
    // not (see the module comment on reflowAll).
    const graph = { people: {}, relationships: {} };
    const addPerson = (id) => {
      graph.people[id] = { id, position: { x: 0, y: 0 } };
    };
    ['gp1', 'gp2', 'f1', 'f2', 'f3', 'busy', 'quiet', 'c1', 'c2', 'c3', 'c4', 'c5'].forEach(addPerson);

    graph.relationships = {
      r1: { kind: 'partner', a: 'gp1', b: 'gp2' },
      r2: { kind: 'parent', a: 'gp1', b: 'busy' },
      r3: { kind: 'parent', a: 'gp2', b: 'busy' },
      r4: { kind: 'parent', a: 'gp1', b: 'quiet' },
      r5: { kind: 'parent', a: 'gp2', b: 'quiet' },
      r6: { kind: 'parent', a: 'busy', b: 'c1' },
      r7: { kind: 'parent', a: 'busy', b: 'c2' },
      r8: { kind: 'parent', a: 'busy', b: 'c3' },
      r9: { kind: 'parent', a: 'busy', b: 'c4' },
      r10: { kind: 'parent', a: 'busy', b: 'c5' },
    };

    const result = reflowAll(graph);
    const busyToQuiet = Math.abs(result.people.busy.position.x - result.people.quiet.position.x);
    // Five grandchildren reserve five slots under "busy"; a plain sibling
    // pair with no descendants at all would sit exactly one slot apart.
    expect(busyToQuiet).toBeGreaterThan(SLOT_STEP);
  });
});

describe('hand-placed cards stay put', () => {
  const placed = (id, x, extra = {}) => ({ id, placed: true, placedGen: 0, position: { x, y: rowY(0) }, ...extra });

  it('never moves two dragged cards 180px apart on an unrelated layout pass', () => {
    // 180px apart: closer than one lattice slot, but the cards (158px wide)
    // don't touch. Both were put there by hand, so both stay.
    const graph = { people: { a: placed('a', 360), b: placed('b', 540), c: { id: 'c', position: { x: 1200, y: 0 } } }, relationships: {} };
    const result = autoLayout(graph);
    expect(result.people.a.position.x).toBe(360);
    expect(result.people.b.position.x).toBe(540);
  });

  it('never moves a dragged card even when another dragged card overlaps it', () => {
    const graph = { people: { a: placed('a', 360), b: placed('b', 400) }, relationships: {} };
    const result = autoLayout(graph);
    expect(result.people.a.position.x).toBe(360);
    expect(result.people.b.position.x).toBe(400);
  });

  it('moves an automatically placed card out of a dragged card\'s way, not the other way round', () => {
    const graph = { people: { a: placed('a', 365.5), auto: { id: 'auto', position: { x: 360, y: 0 } } }, relationships: {} };
    const result = autoLayout(graph);
    expect(result.people.a.position.x).toBe(365.5);
    expect(Math.abs(result.people.auto.position.x - 365.5)).toBeGreaterThanOrEqual(CARD_WIDTH);
  });

  it('puts every card back on its own row, including one an older build let drift off it', () => {
    const graph = { people: { a: placed('a', 360, { position: { x: 360, y: 999 } }) }, relationships: {} };
    expect(autoLayout(graph).people.a.position).toEqual({ x: 360, y: rowY(0) });
  });
});

describe('settleDroppedX', () => {
  const at = (id, x) => ({ id, position: { x, y: 0 } });
  const generation = { a: 0, b: 0, c: 0, d: 1 };

  it('honours the drop exactly, fractions and all, when it overlaps nobody', () => {
    const people = { a: at('a', 360), b: at('b', 700.25) };
    expect(settleDroppedX(people, generation, 'b', 523.75)).toBe(523.75);
  });

  it('nudges only the dropped card to the nearest clear side of the card it landed on', () => {
    const people = { a: at('a', 360), b: at('b', 0) };
    expect(settleDroppedX(people, generation, 'b', 400)).toBe(360 + DROP_CLEARANCE);
    expect(settleDroppedX(people, generation, 'b', 320)).toBe(360 - DROP_CLEARANCE);
  });

  it('skips a side that is itself blocked by a third card', () => {
    // b dropped just right of a; a's right side is taken by c, so the
    // nearest clear spot is a's left side.
    const people = { a: at('a', 360), b: at('b', 0), c: at('c', 360 + DROP_CLEARANCE) };
    expect(settleDroppedX(people, generation, 'b', 380)).toBe(360 - DROP_CLEARANCE);
  });

  it('ignores cards in other rows', () => {
    const people = { a: at('a', 0), d: at('d', 360) };
    expect(settleDroppedX(people, generation, 'a', 360)).toBe(360);
  });
});

describe('a second Tidy moves nobody', () => {
  it("even when two groups in a row are centred on the same spot, and the first Tidy changed one's leftmost card", () => {
    // Cal's father sits on the centre line, so Cal and Dee are centred there.
    // Dee's ex has no parents on the board, so the centre line is his too.
    // Dee starts out left of Cal; Tidy puts Cal first.
    const at = (id, slot) => ({ id, position: { x: slotX(slot), y: 0 } });
    const people = {
      'a-cal': at('a-cal', 6),
      'b-ex': at('b-ex', 0),
      'c-dee': at('c-dee', 2),
      father: at('father', 1),
      wife1: at('wife1', 0),
      wife2: at('wife2', 8),
    };
    const relationships = {
      r1: { id: 'r1', kind: 'partner', a: 'father', b: 'wife1' },
      r2: { id: 'r2', kind: 'partner', a: 'father', b: 'wife2' },
      r3: { id: 'r3', kind: 'parent', a: 'father', b: 'a-cal' },
      r4: { id: 'r4', kind: 'partner', a: 'c-dee', b: 'a-cal' },
      r5: { id: 'r5', kind: 'partner', a: 'c-dee', b: 'b-ex' },
    };
    const once = reflowAll({ people, relationships });
    expect(reflowAll(once).people).toEqual(once.people);
  });
});

describe('Tidy never hides one card under another', () => {
  // Every pair of cards in one row that overlap, as "id/id".
  const overlaps = (people) => {
    const cards = Object.values(people);
    return cards.flatMap((a, i) =>
      cards
        .slice(i + 1)
        .filter((b) => a.position.y === b.position.y && Math.abs(a.position.x - b.position.x) < CARD_WIDTH)
        .map((b) => `${a.id}/${b.id}`)
    );
  };

  it('three siblings, one with a recorded parent and another with a partner, below a wider top row', () => {
    const people = {};
    ['sib3', 'wife', 'top1', 'mum', 'top2', 'sib1', 'top3', 'sib2', 'top4'].forEach((id, i) => {
      people[id] = { id, position: { x: ORIGIN_X + i * SLOT_STEP, y: 0 } };
    });
    const relationships = {
      r1: { kind: 'sibling', a: 'sib1', b: 'sib2' },
      r2: { kind: 'sibling', a: 'sib1', b: 'sib3' },
      r3: { kind: 'parent', a: 'mum', b: 'sib1' },
      r4: { kind: 'partner', a: 'wife', b: 'sib2' },
    };
    const tidied = reflowAll({ people, relationships }).people;
    expect(overlaps(tidied)).toEqual([]);
    // The couple still sit side by side.
    expect(Math.abs(tidied.wife.position.x - tidied.sib2.position.x)).toBe(SLOT_STEP);
  });

  it('holds for thousands of random trees, and a second Tidy moves nobody', () => {
    // A fixed seed, so a failure is the same tree every time.
    let seed = 11;
    const random = (n) => {
      seed = (seed * 16807) % 2147483647;
      return Math.floor((seed / 2147483647) * n);
    };
    const failures = [];
    for (let tree = 0; tree < 4000; tree += 1) {
      const people = {};
      const size = 3 + random(12);
      for (let i = 0; i < size; i += 1) {
        people[`p${i}`] = { id: `p${i}`, position: { x: ORIGIN_X + SLOT_STEP * random(size), y: 0 } };
      }
      // Only links the app itself would accept, made the way it makes them.
      const relationships = {};
      for (let i = 0; i < size * 2; i += 1) {
        const a = `p${random(size)}`;
        const b = `p${random(size)}`;
        const kind = ['parent', 'partner', 'sibling'][random(3)];
        const parents = Object.values(relationships).filter((r) => r.kind === 'parent' && r.b === b).length;
        if (kind === 'parent' && parents >= 2) continue;
        if (!validateRelationship(kind, a, b, people, relationships, {}).ok) continue;
        const links = kind === 'sibling' ? planSiblingMerge(a, b, 'full', relationships).pairs : [{ kind, a, b }];
        links.forEach((link) => {
          const id = `r${Object.keys(relationships).length}`;
          relationships[id] = { id, kind: link.kind, a: link.a, b: link.b };
        });
      }
      const once = reflowAll({ people, relationships });
      const twice = reflowAll(once).people;
      const moved = Object.keys(twice).filter((id) => twice[id].position.x !== once.people[id].position.x);
      const found = [...overlaps(once.people), ...moved.map((id) => `${id} moved again`)];
      if (found.length) {
        const links = Object.values(relationships).map((r) => `${r.kind} ${r.a} ${r.b}`);
        failures.push(`tree ${tree}: ${found.join(', ')} [${links.join('; ')}]`);
      }
    }
    expect(failures).toEqual([]);
  });
});

describe('hand-placed cards keep their place when their row changes (14)', () => {
  const pin = (id, x, gen = 0) => ({ id, placed: true, placedGen: gen, position: { x, y: rowY(gen) } });
  const auto = (id, x, gen = 0) => ({ id, placed: false, placedGen: gen, position: { x, y: rowY(gen) } });
  const people = (...cards) => Object.fromEntries(cards.map((card) => [card.id, card]));
  const links = (...rels) =>
    Object.fromEntries(rels.map(([kind, a, b], i) => [`r${i}`, { id: `r${i}`, kind, a, b }]));
  const addParent = (cards, rels, childId) =>
    autoLayout(
      { people: { ...cards, mum: { id: 'mum' } }, relationships: links(...rels, ['parent', 'mum', childId]) },
      { newId: 'mum', anchorIds: [childId] }
    ).people;

  it('several close-together cards all keep their exact x when a parent is added above them', () => {
    // Neighbours 158 to 200 px apart: clear of each other (cards are 158 px
    // wide), but closer than the 201 px automatic cards keep.
    const xs = { a: 100.5, b: 258.5, c: 418.5, d: 598.75, e: 798.75 };
    const cards = people(...Object.entries(xs).map(([id, x]) => pin(id, x)));
    const rels = [['sibling', 'a', 'b'], ['sibling', 'a', 'c'], ['sibling', 'a', 'd'], ['sibling', 'a', 'e']];
    const result = addParent(cards, rels, 'c');
    Object.entries(xs).forEach(([id, x]) => {
      expect(result[id]).toMatchObject({ placed: true, placedGen: 1, position: { x, y: rowY(1) } });
    });
    expect(result.mum.position.y).toBe(rowY(0));
  });

  it('every row of a family keeps its x, not just the row under the new parent', () => {
    const cards = people(pin('ann', 360), pin('bob', 540), pin('kid1', 333, 1), pin('kid2', 500, 1));
    const rels = [['partner', 'ann', 'bob'], ['parent', 'ann', 'kid1'], ['parent', 'ann', 'kid2']];
    const result = addParent(cards, rels, 'ann');
    expect(result.ann).toMatchObject({ placed: true, position: { x: 360, y: rowY(1) } });
    expect(result.bob).toMatchObject({ placed: true, position: { x: 540, y: rowY(1) } });
    expect(result.kid1).toMatchObject({ placed: true, position: { x: 333, y: rowY(2) } });
    expect(result.kid2).toMatchObject({ placed: true, position: { x: 500, y: rowY(2) } });
  });

  it('cards that already overlapped are not pulled apart by moving row together', () => {
    const result = addParent(people(pin('ann', 360), pin('bob', 400)), [['partner', 'ann', 'bob']], 'ann');
    expect(result.ann.position.x).toBe(360);
    expect(result.bob.position.x).toBe(400);
  });

  it('they keep their x when the top parent is removed and the family moves up', () => {
    const result = autoLayout({
      people: people(pin('ann', 360, 1), pin('bob', 540, 1)),
      relationships: links(['partner', 'ann', 'bob']),
    }).people;
    expect(result.ann).toMatchObject({ placed: true, placedGen: 0, position: { x: 360, y: rowY(0) } });
    expect(result.bob).toMatchObject({ placed: true, placedGen: 0, position: { x: 540, y: rowY(0) } });
  });

  it('someone who marries into a lower row keeps their x and stays hand-placed', () => {
    const result = autoLayout({
      people: people(pin('mum', 360), pin('ann', 360, 1), pin('bob', 900.25)),
      relationships: links(['parent', 'mum', 'ann'], ['partner', 'ann', 'bob']),
    }).people;
    expect(result.bob).toMatchObject({ placed: true, placedGen: 1, position: { x: 900.25, y: rowY(1) } });
  });

  it('landing on a hand-placed card already in the row, only the arriving card moves, and both stay hand-placed', () => {
    const cards = people(pin('ann', 360), pin('bob', 540), pin('gran', 900), pin('kid', 300, 1));
    const result = addParent(cards, [['partner', 'ann', 'bob'], ['parent', 'gran', 'kid']], 'ann');
    expect(result.kid).toMatchObject({ placed: true, position: { x: 300 } });
    expect(result.bob).toMatchObject({ placed: true, position: { x: 540 } });
    // The right of kid is taken by bob, so ann goes to the left.
    expect(result.ann).toMatchObject({ placed: true, position: { x: 300 - DROP_CLEARANCE } });
  });

  it('an automatically placed card already in the row gives way to an arriving hand-placed one', () => {
    const cards = people(pin('ann', 360), pin('gran', 900), auto('kid', 360, 1));
    const result = addParent(cards, [['parent', 'gran', 'kid']], 'ann');
    expect(result.ann).toMatchObject({ placed: true, position: { x: 360 } });
    expect(Math.abs(result.kid.position.x - 360)).toBeGreaterThanOrEqual(CARD_WIDTH);
  });
});
