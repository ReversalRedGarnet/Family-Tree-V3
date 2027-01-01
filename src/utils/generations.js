// Generation is always DERIVED, never hand-entered.
//
// Every relationship is a constraint on the difference between two people's
// generations:
//
//   parent  a -> b   gen(b) = gen(a) + 1
//   partner a <-> b  gen(a) = gen(b)
//   sibling a <-> b  gen(a) = gen(b)
//   other            no constraint
//
// So this is a breadth-first walk over each connected group, assigning
// offsets as it goes. Groups are independent, so each one is normalised to
// start at row 0. Contradictions (someone who must be both above and below
// themselves) can't be satisfied, so the people involved are flagged and the
// first value assigned wins — rendering always proceeds.
import { linksOf } from './links';

function buildAdjacency(people, relationships) {
  const adj = new Map();
  const link = (from, to, delta) => {
    if (!people[from] || !people[to]) return; // dangling reference, skip
    if (!adj.has(from)) adj.set(from, []);
    adj.get(from).push({ to, delta });
  };

  Object.values(relationships).forEach((rel) => {
    if (!rel || !rel.a || !rel.b) return;
    if (rel.kind === 'parent') {
      link(rel.a, rel.b, 1);
      link(rel.b, rel.a, -1);
    } else if (rel.kind === 'partner' || rel.kind === 'sibling') {
      link(rel.a, rel.b, 0);
      link(rel.b, rel.a, 0);
    }
    // 'other' deliberately imposes nothing
  });

  return adj;
}

export function computeGenerations(people, relationships) {
  const adj = buildAdjacency(people, relationships);
  const generation = {};
  const conflicts = new Set();
  const visited = new Set();

  Object.keys(people).forEach((start) => {
    if (visited.has(start)) return;

    const group = [];
    const queue = [start];
    visited.add(start);
    generation[start] = 0;

    while (queue.length) {
      const current = queue.shift();
      group.push(current);

      (adj.get(current) || []).forEach(({ to, delta }) => {
        const expected = generation[current] + delta;
        if (!visited.has(to)) {
          visited.add(to);
          generation[to] = expected;
          queue.push(to);
        } else if (generation[to] !== expected) {
          // Unsatisfiable: keep the first assignment, flag both ends.
          conflicts.add(to);
          conflicts.add(current);
        }
      });
    }

    // Each disconnected group starts at row 0 rather than floating.
    const min = Math.min(...group.map((id) => generation[id]));
    group.forEach((id) => {
      generation[id] -= min;
    });
  });

  return { generation, conflicts };
}

// How many generations below `aId` the existing links already put `bId`
// (negative = above, 0 = same row), or null if nothing connects them yet.
// Walks the same constraint edges computeGenerations does, so it's the
// question to ask BEFORE adding a link: a parent link needs this to be 1 (or
// null), a partner or sibling link needs 0 (or null), and anything else
// would put someone in two generations at once.
export function generationOffset(aId, bId, people, relationships) {
  if (!people[aId] || !people[bId]) return null;
  if (aId === bId) return 0;
  const adj = buildAdjacency(people, relationships);
  const offset = new Map([[aId, 0]]);
  const queue = [aId];
  while (queue.length) {
    const current = queue.shift();
    for (const { to, delta } of adj.get(current) || []) {
      if (offset.has(to)) continue;
      offset.set(to, offset.get(current) + delta);
      if (to === bId) return offset.get(to);
      queue.push(to);
    }
  }
  return null;
}

// Every ancestor of `personId`, walking up parent links.
export function ancestorsOf(personId, people, relationships) {
  const found = new Set();
  const stack = [personId];

  while (stack.length) {
    const current = stack.pop();
    linksOf(current, relationships).forEach((rel) => {
      if (rel.kind !== 'parent' || rel.b !== current) return;
      if (found.has(rel.a)) return;
      found.add(rel.a);
      stack.push(rel.a);
    });
  }
  return found;
}

// Would making `parentId` the parent of `childId` make someone their own
// ancestor? Call BEFORE committing.
export function wouldCreateCycle(parentId, childId, people, relationships) {
  if (parentId === childId) return true;
  return ancestorsOf(parentId, people, relationships).has(childId);
}

// The parents of a person, in insertion order.
export function parentsOf(personId, relationships) {
  return linksOf(personId, relationships)
    .filter((rel) => rel.kind === 'parent' && rel.b === personId)
    .map((rel) => rel.a);
}

// The children of a person (as their parent), in insertion order.
export function childrenOf(personId, relationships) {
  return linksOf(personId, relationships)
    .filter((rel) => rel.kind === 'parent' && rel.a === personId)
    .map((rel) => rel.b);
}

export function partnersOf(personId, relationships) {
  return linksOf(personId, relationships)
    .filter((rel) => rel.kind === 'partner')
    .map((rel) => (rel.a === personId ? rel.b : rel.a));
}

// Partners still current — status is 'together' or unset. Separated,
// divorced and widowed are all left out here, not because the link ended
// (separated hasn't), but because none of the three is a safe partner to
// *assume* someone still shares. Used wherever "the" partner matters for
// auto-linking someone new, e.g. a child only gets both parents
// auto-attached when there's exactly one of these.
export function activePartnersOf(personId, relationships) {
  return linksOf(personId, relationships)
    .filter((rel) => rel.kind === 'partner' && (!rel.status || rel.status === 'together'))
    .map((rel) => (rel.a === personId ? rel.b : rel.a));
}

// Current first, then separated, then the ended ones.
const partnershipRank = (status) => (status === 'together' ? 0 : status === 'separated' ? 1 : 2);

// Who could be the other parent of a new child of `personId`: everyone
// they've been partners with, whether or not it ended, each listed once.
// Someone with more than one record (divorced, then remarried) goes by the
// most current one, or the latest added when they're equally so.
// `preselectedId` is the partner it's safe to assume: the one current
// partner, if there is exactly one.
export function otherParentChoices(personId, people, relationships) {
  const statusOf = new Map();
  linksOf(personId, relationships).forEach((rel) => {
    if (rel.kind !== 'partner') return;
    const id = rel.a === personId ? rel.b : rel.a;
    if (!people[id]) return;
    const status = rel.status || 'together';
    if (!statusOf.has(id) || partnershipRank(status) <= partnershipRank(statusOf.get(id))) statusOf.set(id, status);
  });
  const options = [...statusOf]
    .map(([id, status]) => ({ id, status }))
    .sort((a, b) => partnershipRank(a.status) - partnershipRank(b.status));
  const current = new Set(activePartnersOf(personId, relationships).filter((id) => people[id]));
  return { options, preselectedId: current.size === 1 ? [...current][0] : null };
}

// When A and B become partners, either one may already have a child on
// record from before this relationship existed -- a blended family. That
// child might also belong to the new partner, or might not (a step-parent
// isn't automatically a parent); this only ever surfaces candidates to ASK
// about, one plain yes/no per child, the same way "Add Child" refuses to
// guess a second parent it isn't sure about rather than assuming one.
//
// Returns one entry per child who has exactly one of the two as a recorded
// parent — `existingParentId` is the one already linked, `candidateParentId`
// is the one being asked about. A child already linked to both, or to
// neither, has nothing to ask.
export function findUnlinkedPartnerChildren(aId, bId, relationships) {
  const aChildren = new Set(childrenOf(aId, relationships));
  const bChildren = new Set(childrenOf(bId, relationships));
  const candidates = [];

  aChildren.forEach((childId) => {
    if (childId !== bId && !bChildren.has(childId)) {
      candidates.push({ childId, existingParentId: aId, candidateParentId: bId });
    }
  });
  bChildren.forEach((childId) => {
    if (childId !== aId && !aChildren.has(childId)) {
      candidates.push({ childId, existingParentId: bId, candidateParentId: aId });
    }
  });

  return candidates;
}

// The relationships to actually write once every "also their child?"
// question has been answered — one `parent` link per accepted candidate,
// in the right direction (the candidate parent becomes `a`, the child
// stays `b`). Pure on purpose, same as planSiblingMerge below: the part
// worth getting right here is that N accepted answers become exactly N
// relationships in the one batch that gets committed, not N separate
// commits and not an off-by-one from however the yes/no queue was walked
// to get here.
export function partnerChildLinksToWrite(accepted) {
  return accepted.map((c) => ({ kind: 'parent', a: c.candidateParentId, b: c.childId }));
}

// A parent link with no type recorded predates the type field, and every
// such link was a birth link.
export function isBirthLink(rel) {
  return Boolean(rel) && (!rel.type || rel.type === 'birth');
}

// Works out what kind of siblings two people are from the parents already on
// the board, so the user isn't re-deriving it by hand every time.
//
// Deliberately returns null rather than guessing when the recorded parentage
// is too thin to tell the difference. Two people sharing one parent are only
// half siblings if we actually know they have DIFFERENT second parents — if
// the second parent simply hasn't been entered yet, they may well be full
// siblings, and quietly labelling them "half" would be inventing a fact.
export function inferSiblingType(aId, bId, relationships) {
  if (!aId || !bId || aId === bId) return null;

  const aParentRels = linksOf(aId, relationships).filter((r) => r.kind === 'parent' && r.b === aId);
  const bParentRels = linksOf(bId, relationships).filter((r) => r.kind === 'parent' && r.b === bId);
  const aParents = aParentRels.map((r) => r.a);
  const bParents = bParentRels.map((r) => r.a);
  const shared = aParents.filter((id) => bParents.includes(id));

  if (shared.length >= 2) {
    // Both shared parents are on record for both of them — but if either
    // side's link to one of those shared parents is anything but a birth
    // link (adoptive, step, foster, guardian), this reads as an adopted
    // sibling relationship, not a fully biological one. A birth link on
    // BOTH sides for a shared parent is what "fully biological" actually
    // means; one adoptive link is enough to say otherwise.
    const nonBirth = shared.some((parentId) => {
      const aRel = aParentRels.find((r) => r.a === parentId);
      const bRel = bParentRels.find((r) => r.a === parentId);
      return (aRel?.type && aRel.type !== 'birth') || (bRel?.type && bRel.type !== 'birth');
    });
    return nonBirth
      ? { type: 'adopted', reason: 'They share both recorded parents, but at least one link is not a birth parent.' }
      : { type: 'full', reason: 'They share both recorded parents.' };
  }

  if (shared.length === 1) {
    // Shared through an adoptive, step, foster or guardian link on either
    // side: that's an adopted sibling relationship, same as above.
    const [parentId] = shared;
    const aRel = aParentRels.find((r) => r.a === parentId);
    const bRel = bParentRels.find((r) => r.a === parentId);
    if (!isBirthLink(aRel) || !isBirthLink(bRel)) {
      return {
        type: 'adopted',
        reason: 'They share one recorded parent, and at least one of those links is not a birth parent.',
      };
    }
    // Only a confident call once both sides have a second BIRTH parent on
    // record — a step or adoptive parent says nothing about who the other
    // birth parent is, so it can't rule out full siblings.
    const aBirth = aParentRels.filter(isBirthLink).length;
    const bBirth = bParentRels.filter(isBirthLink).length;
    if (aBirth >= 2 && bBirth >= 2) {
      return { type: 'half', reason: 'They share one parent, but not the other.' };
    }
    return null; // second birth parent missing — genuinely can't tell yet
  }

  // No parent in common. If their parents are partners, that's a step link.
  const stepped = aParents.some((ap) =>
    partnersOf(ap, relationships).some((partnerId) => bParents.includes(partnerId))
  );
  if (stepped) {
    return {
      type: 'step',
      reason: 'They have no parent in common, but their parents are partners.',
    };
  }

  return null;
}

// Everyone currently reachable from `personId` by walking explicit sibling
// links — transitively, so if A-B and B-C are both recorded, A and C count
// as being in the same group even with no direct A-C link yet. Does NOT
// include `personId` itself. Used to merge two sibling groups into one
// whenever a new cross-group sibling link is made: siblinghood is
// transitive in the way "shares a parent" is, so a new link between two
// existing groups implies every cross-pair between them, not just the one
// pair someone actually dragged.
export function siblingGroupOf(personId, relationships) {
  const found = new Set();
  const stack = [personId];

  while (stack.length) {
    const current = stack.pop();
    linksOf(current, relationships).forEach((rel) => {
      if (rel.kind !== 'sibling') return;
      const other = rel.a === current ? rel.b : rel.a;
      if (other === personId || found.has(other)) return;
      found.add(other);
      stack.push(other);
    });
  }
  return found;
}

// The plan for confirming ONE new sibling link (aId, bId, with the type the
// person chose in the dialog) into every relationship it actually implies:
// the explicit pair itself, plus a cross-link for every OTHER pair between
// A's existing sibling group and B's — the transitive closure a new
// cross-group link creates. Pure and side-effect-free on purpose, so the
// merge itself (the part actually worth getting right — a dedup bug here
// either silently drops a pair or writes a duplicate relationship) can be
// checked without a live commit.
//
// Safe to call on its own: if the explicit (aId, bId) pair itself already
// contradicts the board (already parent/child, or already partners), or
// isn't a real pair at all, nothing is written — `pairs` comes back empty
// and `blocked` explains why. Callers that already validate the explicit
// pair first (as every one does today) will just never see `blocked` set.
//
// Every pair OTHER than the explicit one gets its type freshly inferred
// from recorded parentage (inferSiblingType) rather than copying the
// explicit pair's type — two people's actual shared parentage doesn't
// change just because someone else in the group got called "half"
// siblings. Where inference can't tell, the explicit pair's type is the
// closest fact-free default there is.
export function planSiblingMerge(aId, bId, type, relationships) {
  // An implied pair that's already recorded as parent/child or as
  // partners can't ALSO become siblings — the same contradiction
  // validateRelationship refuses for the explicit pair, just reached here
  // through the merge instead of a direct drag.
  //
  // Same for a pair the existing links already put in different generations
  // (an uncle and nephew, say) — siblings share a row by definition. Only
  // the people the relationships mention can be connected at all, so they
  // stand in for the full people map here.
  const linked = {};
  Object.values(relationships).forEach((rel) => {
    linked[rel.a] = true;
    linked[rel.b] = true;
  });
  const contradicts = (x, y) => {
    const direct = Object.values(relationships).some(
      (rel) =>
        (rel.kind === 'parent' || rel.kind === 'partner') &&
        ((rel.a === x && rel.b === y) || (rel.a === y && rel.b === x))
    );
    if (direct) return true;
    const offset = generationOffset(x, y, linked, relationships);
    return offset !== null && offset !== 0;
  };

  // Every caller today runs validateRelationship on the explicit (aId, bId)
  // pair before ever reaching this function, so in practice this never
  // trips — but this function shouldn't have to TRUST that. A future
  // second call site that skips that step must not be able to write a
  // contradictory sibling link just because the merge logic assumed
  // someone else already checked. Nothing is written at all when the
  // explicit pair itself is invalid, since every implied pair below is
  // only meaningful in relation to it.
  if (!aId || !bId || aId === bId) {
    return { pairs: [], impliedCount: 0, skipped: 0, blocked: 'Pick two different people first.' };
  }
  if (contradicts(aId, bId)) {
    return {
      pairs: [],
      impliedCount: 0,
      skipped: 0,
      blocked: 'These two already have a relationship that rules out being siblings.',
    };
  }

  const groupA = [aId, ...siblingGroupOf(aId, relationships)];
  const groupB = [bId, ...siblingGroupOf(bId, relationships)];
  const existingPair = (x, y) =>
    Object.values(relationships).some(
      (rel) => rel.kind === 'sibling' && ((rel.a === x && rel.b === y) || (rel.a === y && rel.b === x))
    );

  const seen = new Set();
  const pairs = [];
  let impliedCount = 0;
  let skipped = 0;

  groupA.forEach((x) => {
    groupB.forEach((y) => {
      if (x === y) return;
      const key = [x, y].sort().join('|');
      if (seen.has(key) || existingPair(x, y)) return;
      seen.add(key);

      const isPrimary = (x === aId && y === bId) || (x === bId && y === aId);
      if (!isPrimary && contradicts(x, y)) {
        skipped += 1;
        return;
      }

      let pairType = type;
      if (!isPrimary) {
        impliedCount += 1;
        pairType = inferSiblingType(x, y, relationships)?.type || type;
      }
      pairs.push({ kind: 'sibling', a: x, b: y, details: { type: pairType } });
    });
  });

  return { pairs, impliedCount, skipped, blocked: null };
}

// ---- Adding a brand-new sibling ----

const NEWCOMER = 'newcomer';

// The parent links a new sibling shares with `siblingId`. Each keeps its own
// kind: with no type it would read as a birth parent, which an adoptive or
// step parent is not.
function sharedParentLinks(siblingId, newId, relationships) {
  return linksOf(siblingId, relationships)
    .filter((rel) => rel.kind === 'parent' && rel.b === siblingId)
    .map((rel) => ({ kind: 'parent', a: rel.a, b: newId, details: rel.type ? { type: rel.type } : {} }));
}

function withLinks(relationships, newId, links) {
  const known = { ...relationships };
  links.forEach(({ details, ...rel }, i) => {
    known[`${newId}-${i}`] = { ...rel, ...details };
  });
  return known;
}

// What kind of sibling someone new would be to `siblingId`, given the same
// parents. Null when the parents on the board don't settle it, and the
// person adding them has to be asked.
export function newSiblingType(siblingId, relationships) {
  const parents = sharedParentLinks(siblingId, NEWCOMER, relationships);
  return inferSiblingType(siblingId, NEWCOMER, withLinks(relationships, NEWCOMER, parents))?.type ?? null;
}

// Every link a new sibling of `siblingId` arrives with: the parents they
// share, the link between the two, and one to each of the rest of the
// sibling group. `chosenType` is the answer to the question, and only counts
// when newSiblingType can't tell.
export function planNewSibling(siblingId, newId, chosenType, relationships) {
  const settled = newSiblingType(siblingId, relationships);
  const type = settled ?? chosenType;

  let parents = sharedParentLinks(siblingId, newId, relationships);
  if (!settled && type === 'step') {
    // Step siblings have no parent in common.
    parents = [];
  } else if (!settled && type === 'adopted') {
    // Unsettled means the one recorded parent is a birth parent, so it's the
    // newcomer who was adopted.
    parents = parents.map((link) => ({ ...link, details: { type: 'adoptive' } }));
  }

  // Parents that settle the type already say how the two are related.
  const initial = settled ? parents : [...parents, { kind: 'sibling', a: siblingId, b: newId, details: { type } }];

  // The newcomer's own parents count when working out the rest of the group.
  const known = withLinks(relationships, newId, parents);
  const { pairs, blocked } = planSiblingMerge(siblingId, newId, type, known);
  if (blocked) return initial;

  // A full sibling is to everyone else what `siblingId` is to them.
  const recordedType = (otherId) =>
    linksOf(siblingId, relationships).find(
      (rel) => rel.kind === 'sibling' && (rel.a === otherId || rel.b === otherId)
    )?.type;
  const others = pairs
    .map((pair) => ({ pair, otherId: pair.a === newId ? pair.b : pair.a }))
    .filter(({ otherId }) => otherId !== siblingId)
    .map(({ pair, otherId }) => ({
      ...pair,
      details: {
        type:
          inferSiblingType(otherId, newId, known)?.type || (type === 'full' && recordedType(otherId)) || type,
      },
    }));
  return [...initial, ...others];
}
