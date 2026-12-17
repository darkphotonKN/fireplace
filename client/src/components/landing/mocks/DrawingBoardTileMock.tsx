'use client';

import { cn } from '@/lib/utils';
import Mock from './Mock';
import { SERVICE_MAP } from './content';
import { BoardGlyph, type BoardGlyphName } from './glyphs';
import ServiceDiagram, { paperStyle } from './ServiceDiagram';

/** The toolbar's two groups, in drawing/ui/Toolbar.tsx's order. */
const TOOLS: readonly BoardGlyphName[] = ['select', 'rectangle', 'ellipse', 'line', 'arrow', 'text', 'pen'];
const HISTORY: readonly BoardGlyphName[] = ['undo', 'redo'];

/** Pressed, statically: the reveal draws an arrow, so Arrow is the tool in hand. */
const PRESSED: BoardGlyphName = 'arrow';

/**
 * The DRAWING BOARD tile (FS-XCTMG R64, R65): `/board` a size down, after
 * BoardPage, DrawingEditor and Toolbar. Warm dotted paper fills the tile's mock
 * area, the floating toolbar sits centred near its top, and the service map
 * from Learn microservices is drawn under it. On reveal an arrow leaves "Plan
 * service" and then "Message queue" arrives at its head; nothing else on the
 * paper moves.
 *
 * Left out, as noise at this size (D29): the style panel, the zoom control, the
 * Save to plan and New board chips, and the tools' number marks.
 *
 * Below `md` the tile sizes to its content, so the paper keeps a 4:3 box of
 * the tile's width, a little taller than the board's 16:10 so the diagram's
 * labels still read on a phone. From `md` up it fills the height its row
 * neighbour sets (R74).
 */
export default function DrawingBoardTileMock() {
  return (
    <Mock className="h-full rounded-none border-0 border-transparent bg-transparent p-0 shadow-none">
      <div
        data-board-paper
        style={paperStyle(16)}
        className="flex aspect-[4/3] h-full flex-col items-center overflow-hidden rounded-xl border border-border/70 px-1.5 pt-2 sm:px-3 sm:pt-3 md:aspect-auto md:min-h-[18rem]"
      >
        <Toolbar />
        <div className="flex min-h-0 w-full flex-1 items-center justify-center px-0.5 py-3 sm:px-2 sm:py-5 lg:px-6 lg:py-6">
          <ServiceDiagram diagram={SERVICE_MAP.diagram} reveal className="h-full w-full max-w-[28rem]" />
        </div>
      </div>
    </Mock>
  );
}

/**
 * The floating toolbar, drawn: Toolbar's bar (`rounded-tile`, hairline border,
 * `bg-card/95`, `shadow-tile`) with spans for buttons. Nine 22px spots and the
 * divider fit the paper at 320px; they grow a step at `sm` and `lg`.
 */
function Toolbar() {
  return (
    <div
      data-board-toolbar
      className="flex shrink-0 items-center rounded-tile border border-border bg-card/95 p-0.5 shadow-tile sm:p-1"
    >
      <span className="flex items-center sm:gap-px">
        {TOOLS.map((name) => (
          <Spot key={name} name={name} />
        ))}
      </span>
      <span data-toolbar-divider className="mx-0.5 h-4 w-px bg-border lg:h-5" />
      <span className="flex items-center sm:gap-px">
        {HISTORY.map((name) => (
          <Spot key={name} name={name} />
        ))}
      </span>
    </div>
  );
}

/** One of the toolbar's buttons, drawn: a span, never a `button` (mocks are decorative). */
function Spot({ name }: { name: BoardGlyphName }) {
  const pressed = name === PRESSED;
  return (
    <span
      data-tool={name}
      data-pressed={pressed || undefined}
      className={cn(
        'flex h-[22px] w-[22px] items-center justify-center rounded-md sm:h-6 sm:w-6 lg:h-7 lg:w-7',
        pressed ? 'bg-primary/15 text-foreground' : 'text-muted-foreground'
      )}
    >
      <BoardGlyph name={name} className="h-3.5 w-3.5 lg:h-4 lg:w-4" />
    </span>
  );
}
