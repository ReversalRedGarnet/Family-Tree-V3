// Card shape is derived from gender, never chosen by hand.
export const GENDERS = [
  { id: 'male', label: 'Male', shape: 'rectangle' },
  { id: 'female', label: 'Female', shape: 'circle' },
];

export const DEFAULT_GENDER = 'male';

export function shapeForGender(gender) {
  return GENDERS.find((g) => g.id === gender)?.shape || 'rectangle';
}

export const COLOR_THEMES = [
  { id: 'cyan', label: 'Cyan', hex: '#0EA5B7' },
  { id: 'teal', label: 'Teal', hex: '#0B6E7C' },
  { id: 'sky', label: 'Sky', hex: '#3B93D6' },
  { id: 'sage', label: 'Sage', hex: '#5FA88C' },
  { id: 'plum', label: 'Plum', hex: '#8C6BA8' },
  { id: 'clay', label: 'Clay', hex: '#D08A6A' },
  { id: 'slate', label: 'Slate', hex: '#5B7C85' },
];

// ---- Relationship model ----
// Every link between two people is one relationship record. Nothing is a
// prerequisite for anything else: you can add a sibling with no parents on
// the board, or a child with no partner.
//
//   partner  a <-> b   same generation
//   parent   a  -> b   a is the parent of b, b sits one generation below
//   sibling  a <-> b   same generation
//   other    a <-> b   no generation constraint at all

export const RELATIONSHIP_KINDS = [
  {
    id: 'partner',
    label: 'Partners',
    hint: 'Married, together, engaged — anyone sharing a partnership.',
    directed: false,
  },
  {
    id: 'parent',
    label: 'Parent and child',
    hint: 'One person is the parent. No second parent needed.',
    directed: true,
  },
  {
    id: 'sibling',
    label: 'Siblings',
    hint: 'Brothers and sisters. Their parents can be added later, or never.',
    directed: false,
  },
  {
    id: 'other',
    label: 'Something else',
    hint: 'Guardian, godparent, close friend — label it yourself.',
    directed: false,
  },
];

export const PARTNER_TYPES = [
  { id: 'marriage', label: 'Married' },
  { id: 'partner', label: 'Partners' },
  { id: 'engaged', label: 'Engaged' },
];

export const PARTNER_STATUS = [
  { id: 'together', label: 'Together' },
  { id: 'separated', label: 'Separated' },
  { id: 'divorced', label: 'Divorced' },
  { id: 'widowed', label: 'Widowed' },
];

export const SIBLING_TYPES = [
  { id: 'full', label: 'Siblings' },
  { id: 'half', label: 'Half siblings' },
  { id: 'step', label: 'Step siblings' },
  { id: 'adopted', label: 'Adopted siblings' },
];

export const PARENT_TYPES = [
  { id: 'birth', label: 'Birth parent' },
  { id: 'adoptive', label: 'Adoptive parent' },
  { id: 'step', label: 'Step parent' },
  { id: 'foster', label: 'Foster parent' },
  { id: 'guardian', label: 'Guardian' },
  { id: 'ward', label: 'Legal guardian' },
];

// ---- Line language ----
// Each relationship reads differently at a glance: colour, dash pattern and
// midpoint marker all carry meaning. The sidebar legend renders the same
// glyphs, so the key and the board never drift apart.
export const LINE_STYLES = {
  marriage:   { color: '#0B6E7C', width: 2.5, dash: null,     marker: 'ring-filled', label: 'Married' },
  partner:    { color: '#0B6E7C', width: 2.5, dash: null,     marker: 'dot',         label: 'Partners' },
  engaged:    { color: '#0B6E7C', width: 2.5, dash: [9, 5],   marker: 'ring-open',   label: 'Engaged' },
  separated:  { color: '#7A9299', width: 2,   dash: [4, 6],   marker: 'none',        label: 'Separated' },
  divorced:   { color: '#7A9299', width: 2,   dash: [4, 6],   marker: 'break',       label: 'Divorced' },
  widowed:    { color: '#7A9299', width: 2.5, dash: null,     marker: 'none',        label: 'Widowed' },
  // Every line colour clears 3:1 against the board (#F6FAFB), the WCAG
  // minimum for graphics: parent 4.1:1, parentSoft 3.4:1, other 3.5:1.
  // parentSoft stays the lighter of the two parent blues, and is dashed.
  parent:     { color: '#0B8796', width: 2,   dash: null,     marker: 'none',        label: 'Parent and child' },
  // Covers every PARENT_TYPES entry except 'birth' — step, adoptive, foster,
  // guardian and ward alike. Named generically on purpose: a list of types here
  // would go out of date whenever PARENT_TYPES changes. This follows the
  // same rule the line style uses (type !== 'birth').
  parentSoft: { color: '#2F94A2', width: 2,   dash: [6, 4],   marker: 'none',        label: 'Non-birth parent' },
  sibling:    { color: '#7A9299', width: 2,   dash: [2, 5],   marker: 'none',        label: 'Siblings (full)' },
  // Same arch, same dash — only the colour differs, matching how parent
  // vs. parentSoft are also distinguished by colour alone (both leave
  // marker at 'none'). A muted colour rather than a new dash pattern or
  // marker keeps a half/step/adopted arch reading as "still a sibling
  // link" at a glance, not a visually unrelated relationship.
  //
  // A deliberately different hue from `sibling`'s blue-grey, not just a
  // lighter/darker version of it, so the two are easy to tell apart. This
  // muted indigo clears 12:1 against the board and 3.9:1 against `sibling`.
  siblingSoft: { color: '#332F4D', width: 2,  dash: [2, 5],   marker: 'none',        label: 'Siblings (half / step / adopted)' },
  other:      { color: '#6F8990', width: 1.75, dash: [1, 5],  marker: 'none',        label: 'Other link' },
};

// ---- Layout ----
export const ROW_HEIGHT = 210;
export const CARD_WIDTH = 158;
export const CARD_HEIGHT = 92;
export const TOP_MARGIN = 120;
export const COLUMN_GAP = 44;
export const OVERLAP_THRESHOLD = 0.3;

// How close a dropped card's centre has to be to a line before the drop
// counts as landing ON it. Kept tight, and only ever consulted after the
// card-overlap test has already said no, so dropping someone next to a
// couple still reads as a link between two people rather than a new child.
// The lines being aimed at run through the gap between two rows, which is
// ROW_HEIGHT - CARD_HEIGHT clear of any card.
export const LINE_DROP_TOLERANCE = 26;
export const MAX_HISTORY = 50;

// A touch drag gets a more forgiving target than a mouse one, on both kinds
// of drop. Two reasons, not one: a fingertip is simply wider than a cursor
// tip, and — unlike a cursor, which sits beside what it's pointing at — a
// finger sits directly on top of the very highlight meant to confirm the
// hit, so the feedback that would otherwise let you correct a near-miss is
// hidden by the thing making it.
export const TOUCH_LINE_DROP_TOLERANCE = 40;
export const TOUCH_OVERLAP_THRESHOLD = 0.22;

// Horizontal distance between the centres of two neighbouring cards. Also
// the step used when hunting for a free slot beside an existing person.
export const SLOT_STEP = CARD_WIDTH + COLUMN_GAP;

// The board's centre line. Every automatically-placed card sits on the
// lattice ORIGIN_X + n * SLOT_STEP, and the slot finder settles ties in
// favour of whichever candidate is nearer this line — which is what keeps
// the board from leaning one way as it grows. Cards dragged by hand are
// deliberately left off the lattice: the user put them exactly there.
export const ORIGIN_X = 360;

// Two cards are competing for the same space when their centres are closer
// than this. A pixel under SLOT_STEP, so a card sitting exactly one step
// away still reads as clear despite floating-point drift.
export const MIN_SLOT_GAP = SLOT_STEP - 1;

// A hand-dropped card that lands overlapping a neighbour is nudged to sit
// this far from it, centre to centre: just clear, with a small visible gap.
export const DROP_CLEARANCE = CARD_WIDTH + 12;

// ---- Card text ----
// Shared by every card shape. The name box is exactly two lines tall, so a
// long name ends in an ellipsis instead of running over the lifespan.
export const CARD_NAME_FONT_SIZE = 13.5;
export const CARD_NAME_LINE_HEIGHT = 1.15;
export const CARD_SUB_FONT_SIZE = 10.5; // lifespan, and the memorial band's text
export const CARD_TEXT_INSET = 36; // total left + right margin for text on a card
export const CARD_LIFESPAN_Y = 4; // top of the lifespan line, from the card's centre
export const CARD_BAND_HEIGHT = 20; // the memorial band along a deceased card's base

// The band's height, and where its text starts from the card's centre. A
// circle narrows towards its base, so the longer text of an approximate year
// needs a slightly taller band to sit higher up, where there's room for it.
export function memorialBand(isCircle, hasApproxYear) {
  const height = CARD_BAND_HEIGHT + (isCircle && hasApproxYear ? 4 : 0);
  return { height, textY: CARD_HEIGHT / 2 - height + (isCircle ? 3.5 : 5) };
}

// ---- Board ----
// Empty space kept round the tree when fitting it on screen or exporting.
export const BOARD_PADDING = 140;
// One press of the zoom buttons zooms in or out by this factor.
export const ZOOM_BUTTON_STEP = 1.2;
// The hint chip at the top of the board (Select multiple, N selected):
// ink on white, checked against 4.5:1 in contrast.test.js.
export const BOARD_CHIP = { text: '#103A44', background: '#FFFFFF', border: '#D3E7EB' };
// How far an arrow key pans the board, in screen pixels (with Shift: the
// larger step).
export const ARROW_PAN_STEP = 60;
export const ARROW_PAN_STEP_LARGE = 240;
// How far the pointer moves from mousedown on the empty board before it's
// a marquee rather than a click.
export const MARQUEE_THRESHOLD = 4;

// ---- Breakpoint used by the responsive layout ----
export const MOBILE_BREAKPOINT = 768;

// ---- Export templates ----
// Purely a presentation choice for the exported PNG/PDF. The editable board
// itself never uses these — it always renders in the "board" appearance
// below, which is why that entry's colours mirror what Canvas and
// PersonNode already use by default.
//
// Deliberately leaves relationship-line colours alone even in the darker
// template: those colours carry meaning (divorced vs. widowed vs. step),
// and a template is a paper-and-ink choice, not a re-edit of what the lines
// say.
export const EXPORT_THEMES = [
  {
    id: 'board',
    label: 'Board',
    description: 'Exactly how it looks on screen.',
    background: '#F6FAFB',
    fontFamily: 'Proxima Nova, proxima-nova, system-ui, sans-serif',
    memoColor: '#4E6E77',
    card: {
      living: { fill: '#FFFFFF', title: '#103A44', sub: '#4E6E77' },
      gone: { fill: '#EEF3F4', title: '#4A6870', sub: '#4E6E77', band: '#4E6E77' },
    },
  },
  {
    id: 'parchment',
    label: 'Parchment keepsake',
    description: 'Warm, archival tones and a serif hand — built for printing or framing.',
    background: '#F1E7D2',
    fontFamily: 'Georgia, "Times New Roman", serif',
    // Same warm browns as before, each darkened just enough to clear 4.5:1
    // where it carries text: the memo on the paper (4.6:1), the lifespan on
    // a card (5.2:1), white text on the memorial band (4.7:1).
    memoColor: '#7A6449',
    card: {
      living: { fill: '#FBF6EA', title: '#5B4632', sub: '#7A6449' },
      gone: { fill: '#EFE2C4', title: '#6E5A42', sub: '#735E44', band: '#87704E' },
    },
  },
];

export function exportThemeFor(id) {
  return EXPORT_THEMES.find((t) => t.id === id) || EXPORT_THEMES[0];
}
