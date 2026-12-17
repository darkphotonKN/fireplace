'use client';

import Mock from './Mock';
import MilestoneCard from './MilestoneCard';
import { MICROSERVICES_MILESTONE, SERVICE_MAP } from './content';
import { Paperclip, PenLine } from './glyphs';
import ServiceDiagram, { paperStyle } from './ServiceDiagram';
import { RevealSwap } from '../bento/reveal';

/**
 * When the drawing drops into its slot, in ms: a beat after the pointer lands,
 * so the card and the empty slot read first. Plus the module's --reveal-ms it
 * stays inside BentoTile's REVEAL_MS (R36: no delay over 500ms).
 */
const DROP_MS = 120;

/**
 * The PLAN DRAWINGS tile (FS-XCTMG R66): a plan's grid in its narrow fold, the
 * way FS-KP5R3 R72 lays drawings among the cards. The Microservices card, and
 * straight under it an open slot, a dashed outline the drawing tile's size, as
 * the margin's drag shows where a tile will land, with a quiet hint centred in
 * it at rest (a clip and "Drop a drawing here"), so the slot never reads as a
 * large empty box. On reveal the service map drops into it from a little above
 * and the outline fades out under it, the hint with it: they are one leaving
 * part, so the end state, reduced motion's included, has no hint.
 *
 * The slot and the tile share one cell, so the tile's box is held from the
 * start and nothing moves when it lands (R76). With JS off, or before a
 * reveal, the card and the hinted slot read on their own.
 */
export default function PlanDrawingsTileMock() {
  return (
    <Mock className="flex h-full flex-col gap-4 rounded-none border-0 border-transparent bg-transparent p-0 shadow-none">
      <MilestoneCard milestone={MICROSERVICES_MILESTONE} shown={3} more />
      <RevealSwap
        from="above"
        delay={DROP_MS}
        before={
          <span
            data-drawing-slot
            className="flex h-full flex-col items-center justify-center gap-1.5 rounded-tile border-[1.5px] border-dashed border-primary/60 bg-primary/5 p-3 text-muted-foreground"
          >
            <Paperclip className="h-4 w-4 opacity-70" />
            <span data-slot-hint className="text-xs">
              Drop a drawing here
            </span>
          </span>
        }
        after={<DrawingTile />}
      />
    </Mock>
  );
}

/**
 * The drawing's tile, after DrawingTile: the clip riding its top edge, the
 * 16:10 thumbnail on the board's paper holding the diagram's end state (what
 * the board drew), the pen glyph and title, then when it was edited and where
 * it came from. A slight static lean, as the margin's tiles have.
 */
function DrawingTile() {
  return (
    <span
      data-drawing-tile
      className="relative block -rotate-[0.6deg] rounded-tile border border-transparent bg-foreground/[0.04] p-2 pb-2.5 shadow-tile dark:border-border"
    >
      <span data-clip className="absolute -top-2 left-5 z-10 text-primary">
        <Paperclip className="h-5 w-5" />
      </span>
      <span
        data-thumbnail
        style={paperStyle(10)}
        className="flex aspect-[16/10] items-center justify-center overflow-hidden rounded-[calc(var(--fp-radius-tile)-6px)] p-3"
      >
        <ServiceDiagram diagram={SERVICE_MAP.diagram} className="h-full w-full" />
      </span>
      <span className="flex items-start gap-1.5 px-1 pt-2">
        <PenLine className="mt-[3px] h-3.5 w-3.5 text-foreground/50" />
        <span className="min-w-0 flex-1 break-words text-sm font-semibold leading-5 text-foreground">
          {SERVICE_MAP.title}
        </span>
      </span>
      <span className="block px-1 pt-0.5 text-xs text-muted-foreground">Edited just now</span>
      <span className="block px-1 pt-0.5 text-xs text-muted-foreground">Clipped from your board</span>
    </span>
  );
}
