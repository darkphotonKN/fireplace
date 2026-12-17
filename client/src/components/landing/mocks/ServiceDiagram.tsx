import type { CSSProperties } from 'react';
import { cn } from '@/lib/utils';
import { noteLinesOf, type MockDiagram } from './content';
import { RevealIn } from '../bento/reveal';

/**
 * When the arriving arrow and then its box come in, in ms (R65: the arrow
 * first). Plus the module's --reveal-ms both stay inside BentoTile's REVEAL_MS
 * (R36: no delay over 500ms).
 */
const ARROW_MS = 60;
const BOX_MS = 260;

/** The board's Plain face, the system stack the canvas sets labels in. */
const PLAIN = 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

// The grid, in viewBox units: two columns of boxes, the start boxes down the
// first, the arriving box and the note in the second.
const BOX_W = 132;
const BOX_H = 40;
const MARGIN = 12;
const COL_GAP = 72;
const ROW_GAP = 40;
const WIDTH = MARGIN * 2 + BOX_W * 2 + COL_GAP;
/** How far an arrow stops short of the box it leaves or reaches. */
const ARROW_GAP = 5;

const colX = (col: 0 | 1) => MARGIN + col * (BOX_W + COL_GAP);
const rowY = (row: number) => MARGIN + row * (BOX_H + ROW_GAP);

/**
 * The board's warm paper (FS-XCTMG R64): the `--drawing-*` tokens, read with
 * `var()` because they are hex, never `hsl()`. A soft glow over a dot grid
 * `spacing` px apart, as the canvas paints its paper, a size down.
 */
export function paperStyle(spacing: number): CSSProperties {
  return {
    backgroundColor: 'var(--drawing-paper)',
    backgroundImage:
      'radial-gradient(ellipse at 50% 45%, var(--drawing-glow), transparent 70%), radial-gradient(circle, var(--drawing-grid) 1px, transparent 1.5px)',
    backgroundSize: `100% 100%, ${spacing}px ${spacing}px`,
  };
}

/**
 * The service map as one inline `svg` (FS-XCTMG R64, R65), drawn from
 * `content.ts` and scaled by its `viewBox`: large on the DRAWING BOARD, small
 * as PLAN DRAWINGS' thumbnail. Boxes and arrows in the painted ink, the note in
 * the Hand face (Plain until it loads) and coral.
 *
 *   [API gateway]
 *         ↓
 *   [Plan service] ──→ [Message queue]     arrives on reveal
 *         ↓
 *   [Postgres]           3 retries,
 *                        then the DLQ
 *
 * `reveal`: the arriving arrow and box are reveal parts, the arrow first, laid
 * out from the start and invisible, so nothing else moves and the box never
 * changes. Without it they are simply drawn: the end state, as a thumbnail
 * holds what the board drew.
 */
export default function ServiceDiagram({
  diagram,
  reveal = false,
  className,
}: {
  diagram: MockDiagram;
  reveal?: boolean;
  className?: string;
}) {
  const { boxes, note, arriving } = diagram;
  const from = boxes.indexOf(arriving.from);
  const height = rowY(boxes.length) - ROW_GAP + MARGIN;
  // The note sits in the second column, a row under the arriving box, or over
  // it when the arrow leaves from the last box.
  const noteRow = from + 1 < boxes.length ? from + 1 : from - 1;
  const noteX = colX(1) + BOX_W / 2;
  const noteY = rowY(noteRow) + BOX_H / 2;
  const lines = noteLinesOf(note);
  const arrivingArrow = (
    <Arrow
      x1={colX(0) + BOX_W + ARROW_GAP}
      y1={rowY(from) + BOX_H / 2}
      x2={colX(1) - ARROW_GAP}
      y2={rowY(from) + BOX_H / 2}
    />
  );
  const arrivingBox = <Box label={arriving.label} x={colX(1)} y={rowY(from)} />;

  return (
    <svg
      data-diagram
      viewBox={`0 0 ${WIDTH} ${height}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn('block', className)}
      style={{ color: 'var(--drawing-ink-painted)' }}
    >
      {boxes.map((label, row) => (
        <Box key={label} label={label} x={colX(0)} y={rowY(row)} />
      ))}
      {boxes.slice(1).map((label, i) => (
        <Arrow
          key={label}
          x1={colX(0) + BOX_W / 2}
          y1={rowY(i) + BOX_H + ARROW_GAP}
          x2={colX(0) + BOX_W / 2}
          y2={rowY(i + 1) - ARROW_GAP}
        />
      ))}

      {reveal ? (
        <>
          <RevealIn as="g" delay={ARROW_MS}>
            {arrivingArrow}
          </RevealIn>
          <RevealIn as="g" delay={BOX_MS}>
            {arrivingBox}
          </RevealIn>
        </>
      ) : (
        <>
          {arrivingArrow}
          {arrivingBox}
        </>
      )}

      <text
        data-diagram-note
        textAnchor="middle"
        stroke="none"
        fontSize="20"
        transform={`rotate(-3 ${noteX} ${noteY})`}
        style={{ fill: 'var(--drawing-ink-coral)', fontFamily: `var(--font-caveat), ${PLAIN}` }}
      >
        {lines.map((line, i) => (
          <tspan key={i} x={noteX} y={noteY + (i - (lines.length - 1) / 2) * 22} dominantBaseline="central">
            {line}
          </tspan>
        ))}
      </text>
    </svg>
  );
}

/** A rectangle with its label set in the middle, on one line. */
function Box({ label, x, y }: { label: string; x: number; y: number }) {
  return (
    <g data-diagram-box={label}>
      <rect x={x} y={y} width={BOX_W} height={BOX_H} rx="8" />
      <text
        x={x + BOX_W / 2}
        y={y + BOX_H / 2}
        textAnchor="middle"
        dominantBaseline="central"
        fill="currentColor"
        stroke="none"
        fontSize="14"
        style={{ fontFamily: PLAIN }}
      >
        {label}
      </text>
    </g>
  );
}

/** Head length and half-width, as the canvas's solid head draws it a size down. */
const HEAD_LENGTH = 9;
const HEAD_HALF = 4.5;

/** A straight arrow: the shaft to the base of a small filled head. */
function Arrow({ x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number }) {
  const length = Math.hypot(x2 - x1, y2 - y1);
  const [ux, uy] = [(x2 - x1) / length, (y2 - y1) / length];
  const [bx, by] = [x2 - ux * HEAD_LENGTH, y2 - uy * HEAD_LENGTH];
  const head = `M${x2} ${y2} L${bx - uy * HEAD_HALF} ${by + ux * HEAD_HALF} L${bx + uy * HEAD_HALF} ${by - ux * HEAD_HALF} Z`;
  return (
    <g data-diagram-arrow>
      <path d={`M${x1} ${y1} L${bx} ${by}`} />
      <path d={head} fill="currentColor" />
    </g>
  );
}
