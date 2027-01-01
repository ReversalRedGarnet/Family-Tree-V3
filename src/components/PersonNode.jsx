import { memo, useRef } from 'react';
import { Group, Ellipse, Rect, Circle, Text } from 'react-konva';
import {
  CARD_WIDTH,
  CARD_HEIGHT,
  CARD_NAME_FONT_SIZE as NAME_FONT,
  CARD_NAME_LINE_HEIGHT as NAME_LINE,
  CARD_SUB_FONT_SIZE,
  CARD_TEXT_INSET,
  CARD_LIFESPAN_Y,
  COLOR_THEMES,
  exportThemeFor,
  memorialBand,
  shapeForGender,
} from '../utils/constants';
import { formatLifespan, isApprox } from '../utils/dates';
import { formatName } from '../utils/names';

const W = CARD_WIDTH;
const H = CARD_HEIGHT;
const FONT = 'Proxima Nova, proxima-nova, system-ui, sans-serif';

const HALF_W = W / 2;
const HALF_H = H / 2;

// On screen a card always looks like the "Board" export template. Every
// text colour clears 4.5:1 on its fill; the band carries white text (5.5:1).
const { living: LIVING, gone: GONE } = exportThemeFor('board').card;
// A deceased card's outline: quieter than a living card's colour, but
// still 3:1 against the board so the card's edge stays visible.
const GONE_STROKE = '#7A9299';

// Clipping the memorial band to the card silhouette means one treatment
// works for both shapes: a straight edge on a rectangle, a chord on a circle.
function clipToShape(shape) {
  if (shape === 'circle') {
    return (ctx) => {
      ctx.beginPath();
      ctx.ellipse(0, 0, HALF_W, HALF_H, 0, 0, Math.PI * 2);
      ctx.closePath();
    };
  }
  return (ctx) => {
    ctx.beginPath();
    ctx.rect(-HALF_W, -HALF_H, W, H);
    ctx.closePath();
  };
}

// Konva calls any two clicks on the same card a double-click, whatever the
// mouse button, so a click followed quickly by a right-click would open
// Edit instead of the menu (AUDIT F11). Only two primary-button presses count.
export function isPrimaryDoubleClick(lastTwoButtons) {
  return lastTwoButtons.length === 2 && lastTwoButtons.every((button) => button === 0);
}

function PersonNode({
  person,
  x,
  y,
  selected,
  highlighted,
  conflicted,
  registerRef,
  onDragStart,
  onDragMove,
  onDragEnd,
  onClick,
  onDblClick,
  onContextMenu,
  onConflictClick,
  exportTheme, // only ever set during export capture — see App.jsx
}) {
  // The buttons of this card's last two mouse presses.
  const pressedButtonsRef = useRef([]);
  const shape = shapeForGender(person.gender);
  const isCircle = shape === 'circle';
  const theme = COLOR_THEMES.find((c) => c.id === person.colorTheme)?.hex || '#0EA5B7';
  const gone = person.living === false;
  // A template restyles the paper and ink, never a person's own chosen
  // accent colour — that's their distinguishing detail, not the template's.
  const fontFamily = exportTheme?.fontFamily || FONT;
  const livingTone = exportTheme?.card?.living || LIVING;
  const goneTone = exportTheme?.card?.gone || GONE;
  const tone = gone ? goneTone : livingTone;

  const name = formatName(person);
  const lifespan = formatLifespan(person);
  const band = memorialBand(isCircle, isApprox(person, 'birthYear') || isApprox(person, 'deathYear'));

  const stroke = highlighted ? '#0EA5B7' : selected ? '#0B6E7C' : gone ? GONE_STROKE : theme;
  const shapeProps = {
    fill: tone.fill,
    stroke,
    strokeWidth: highlighted ? 3.5 : selected ? 3 : 2,
    shadowColor: highlighted ? 'rgba(14,165,183,0.45)' : 'rgba(16,58,68,0.18)',
    shadowBlur: highlighted ? 18 : 10,
    shadowOffsetY: 3,
    shadowOpacity: gone ? 0.5 : 1,
    lineJoin: 'round',
    // Konva's default (true) redraws a shape TWICE through an offscreen
    // buffer whenever it has both a shadow and a fill+stroke together, to
    // avoid the shadow doubling up under the stroke -- a correctness
    // guarantee this card never needed (the shadow only ever needs to look
    // roughly right, not pixel-perfect), and one that made every card on
    // the board redraw itself twice on every repaint. Measured directly:
    // with the default left on, a 150-person board took ~44s to become
    // interactive after load and ~5-6s per drag-move event; with it off,
    // ~1.9s to load and ~60ms per drag-move event -- this one flag was the
    // entire difference, not the per-frame hit-test scan or the lack of
    // memoisation on this component (both measured separately and found
    // negligible by comparison).
    perfectDrawEnabled: false,
  };

  // Both shapes are full-bleed, so they share the same text metrics.
  //
  // The name gets a box exactly two lines tall: Konva only applies
  // `ellipsis` to text that has a height, and without one a long name
  // wrapped down over the lifespan. With a lifespan the box grows upward
  // from the line just above it, so a one-line name sits where it always
  // did; without one, the name is centred.
  const nameHeight = Math.ceil(NAME_FONT * NAME_LINE * 2);
  const nameY = lifespan ? -nameHeight : -nameHeight / 2;
  const nameWidth = W - CARD_TEXT_INSET;
  const lifespanY = CARD_LIFESPAN_Y;
  const lifespanWidth = W - CARD_TEXT_INSET;

  return (
    <Group
      ref={registerRef}
      x={x}
      y={y}
      draggable
      // A click with a slightly shaky hand shouldn't count as a drag.
      dragDistance={3}
      onDragStart={(e) => onDragStart?.(person.id, e)}
      onDragMove={(e) => onDragMove(person.id, e.target.x(), e.target.y())}
      onDragEnd={(e) => onDragEnd(person.id, e.target.x(), e.target.y(), e.target, e.evt)}
      onClick={(e) => onClick(person.id, e)}
      onTap={(e) => onClick(person.id, e)}
      onMouseDown={(e) => {
        pressedButtonsRef.current = [...pressedButtonsRef.current, e.evt.button].slice(-2);
      }}
      onDblClick={() => {
        if (isPrimaryDoubleClick(pressedButtonsRef.current)) onDblClick(person.id);
      }}
      onDblTap={() => onDblClick(person.id)}
      onContextMenu={(e) => onContextMenu(person.id, e)}
      onMouseEnter={(e) => {
        const container = e.target.getStage()?.container();
        if (container) container.style.cursor = 'grab';
      }}
      onMouseLeave={(e) => {
        const container = e.target.getStage()?.container();
        if (container) container.style.cursor = '';
      }}
    >
      {isCircle ? (
        <Ellipse radiusX={HALF_W} radiusY={HALF_H} {...shapeProps} />
      ) : (
        <Rect x={-HALF_W} y={-HALF_H} width={W} height={H} {...shapeProps} />
      )}

      <Text
        text={name}
        x={-nameWidth / 2}
        y={nameY}
        width={nameWidth}
        height={nameHeight}
        align="center"
        verticalAlign={lifespan ? 'bottom' : 'middle'}
        fontFamily={fontFamily}
        fontStyle="600"
        fontSize={NAME_FONT}
        lineHeight={NAME_LINE}
        fill={tone.title}
        wrap="word"
        ellipsis
        listening={false}
      />

      {lifespan && !gone && (
        <Text
          text={lifespan}
          x={-lifespanWidth / 2}
          y={lifespanY}
          width={lifespanWidth}
          align="center"
          fontFamily={fontFamily}
          fontSize={CARD_SUB_FONT_SIZE}
          fill={tone.sub}
          listening={false}
        />
      )}

      {/* Deceased cards carry a grey band along the base, clipped to the
          card's own outline. Scannable across a whole row without reading
          a single name. */}
      {gone && (
        <Group clipFunc={clipToShape(shape)} listening={false}>
          <Rect
            x={-HALF_W}
            y={HALF_H - band.height}
            width={HALF_W * 2}
            height={band.height}
            fill={goneTone.band}
          />
          <Text
            text={lifespan ? `✝  ${lifespan}` : '✝'}
            x={-HALF_W}
            y={band.textY}
            width={HALF_W * 2}
            align="center"
            fontFamily={fontFamily}
            fontSize={CARD_SUB_FONT_SIZE}
            fill="#FFFFFF"
          />
        </Group>
      )}

      {conflicted && (
        <Group
          x={HALF_W - 14}
          y={-HALF_H + 6}
          onClick={(e) => {
            e.cancelBubble = true;
            onConflictClick?.(person.id);
          }}
          onTap={(e) => {
            e.cancelBubble = true;
            onConflictClick?.(person.id);
          }}
          onMouseEnter={(e) => {
            const container = e.target.getStage()?.container();
            if (container) container.style.cursor = 'help';
          }}
          onMouseLeave={(e) => {
            const container = e.target.getStage()?.container();
            if (container) container.style.cursor = 'grab';
          }}
        >
          {/* Same red as the "rose" danger colour (tailwind.config.js) --
              Konva can't consume a Tailwind token, so it's kept in sync by
              hand; a literal #E86A6A here would drift the moment rose does. */}
          <Circle radius={9} fill="#B83A3A" />
          <Text text="!" x={-2.5} y={-6} fontSize={12} fontStyle="bold" fill="#FFFFFF" />
        </Group>
      )}
    </Group>
  );
}

// Every prop that actually feeds into the JSX above, checked explicitly
// rather than trusting memo's default shallow compare to happen to cover
// the same ground forever as props get added or renamed:
//   person, x, y            -- name/gender/colour/dates/living AND position
//   selected/highlighted/
//     conflicted             -- stroke, shadow, and whether the badge renders
//   exportTheme              -- font family and card tone during export capture
// `person` is compared by reference on purpose, not by field: every commit
// in useFamilyTree.js that touches one person spreads the OTHERS through
// unchanged (`{ ...g.people, [id]: {...} }`), so an unrelated card's
// `person` object keeps the exact same reference across a render that
// doesn't concern it -- a reference check is both correct and free of
// needing to enumerate every field by hand.
//
// The callback props (registerRef, onDragStart, onClick, ...) are compared
// too, not skipped: Canvas.jsx is responsible for keeping their identities
// stable across renders that don't concern this card (see the registerRef
// cache and the hoisted click/context-menu handlers there), and comparing
// them here is what makes a slip on that side (a callback that starts
// changing identity every render again) fail as "this card keeps
// re-rendering," not as a silent stale closure attached to Konva.
function personPropsAreEqual(prev, next) {
  return (
    prev.person === next.person &&
    prev.x === next.x &&
    prev.y === next.y &&
    prev.selected === next.selected &&
    prev.highlighted === next.highlighted &&
    prev.conflicted === next.conflicted &&
    prev.exportTheme === next.exportTheme &&
    prev.registerRef === next.registerRef &&
    prev.onDragStart === next.onDragStart &&
    prev.onDragMove === next.onDragMove &&
    prev.onDragEnd === next.onDragEnd &&
    prev.onClick === next.onClick &&
    prev.onDblClick === next.onDblClick &&
    prev.onContextMenu === next.onContextMenu &&
    prev.onConflictClick === next.onConflictClick
  );
}

export default memo(PersonNode, personPropsAreEqual);
