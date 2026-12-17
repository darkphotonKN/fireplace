'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import Section from '../Section';
import BentoTile from './BentoTile';
import PlanTileMock from '../mocks/PlanTileMock';
import TodayTileMock from '../mocks/TodayTileMock';
import ReviewTileMock from '../mocks/ReviewTileMock';
import MilestonesTileMock from '../mocks/MilestonesTileMock';
import CalendarTileMock from '../mocks/CalendarTileMock';
import FocusTileMock from '../mocks/FocusTileMock';
import MyDayTileMock from '../mocks/MyDayTileMock';
import SearchTileMock from '../mocks/SearchTileMock';
import NotesTileMock from '../mocks/NotesTileMock';
import DrawingBoardTileMock from '../mocks/DrawingBoardTileMock';
import PlanDrawingsTileMock from '../mocks/PlanDrawingsTileMock';

/** S1 and S4 grow a third column at lg (R47, R61); S2 and S3 stay at two. */
const THREE_UP = 'grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3';
const TWO_UP = 'grid grid-cols-1 gap-4 md:grid-cols-2';

interface FeatureSectionProps {
  heading: string;
  subhead: string;
  /** The grid's whole class string, so Tailwind's scanner sees it. */
  grid: string;
  children: ReactNode;
}

/**
 * One feature beat (R46): a `Section`, so it rises in on its own, with an `h2`
 * and a one-line subhead left-aligned over its grid. One treatment for all
 * four (R75), a step below the close's `h2`, in `foreground`: the hero's underline
 * stays the page's one coral moment. Spacing between beats is `Section`'s own.
 */
function FeatureSection({ heading, subhead, grid, children }: FeatureSectionProps) {
  return (
    <Section>
      {/* Explicit size: base styles pin `h2` to 24px. */}
      <h2 className="text-3xl font-bold leading-[1.1] tracking-tight text-foreground md:text-4xl">{heading}</h2>
      <p className="mt-3 max-w-2xl text-lg leading-relaxed text-muted-foreground">{subhead}</p>
      <div data-bento-grid className={cn('mt-10 md:mt-12', grid)}>
        {children}
      </div>
    </Section>
  );
}

/**
 * The feature tiles, after the hero, as four beats you scroll through
 * (FS-XCTMG R46–R50, R60, D23, D28): the whole road, then just today, then
 * closing it, then thinking on paper. Each is its own `Section`, so each rises
 * in with `riseIn` on its own.
 *
 *   S1 "The whole road."         md (2 cols)                  lg (3 cols)
 *                                PLAN · MILESTONES            PLAN · MILESTONES (lg)
 *                                SEARCH · CALENDAR            SEARCH (lg) · CALENDAR
 *   S2 "Then just today."        TODAY · FOCUS MODE           (same: never 3 columns)
 *                                MY DAY (full)
 *   S3 "When the day's done."    REVIEW · NOTES               (same)
 *   S4 "Sketch it out."          DRAWING BOARD ·              DRAWING BOARD (lg) ·
 *                                PLAN DRAWINGS                PLAN DRAWINGS
 *
 * Placement is DOM order alone: no `grid-flow-dense`, no `order-*`, so the tab
 * order is the order the eye reads. Wide tiles say so with BentoTile's `span`;
 * `lg` is one column at md, so S1's md rows fall out of DOM order with no other
 * class.
 *
 * Captions checkerboard (R52, D24): each tile's `captionAt` is fixed here so
 * neighbours differ across and down at md and lg (R52, R63). In S2, My day spans under
 * both Today and Focus mode, so it differs from Focus mode, its DOM neighbour.
 *
 * Every tile passes a `caption` (R32): product copy, kept beside its label and
 * never in `mocks/content.ts`, held to R35's rule by the grid's caption test.
 *
 * Never parallaxed (R21): nothing here sits in a `ParallaxLayer`.
 */
export default function BentoGrid() {
  return (
    <>
      <FeatureSection
        heading="The whole road."
        subhead="Your project laid out start to finish, and how far you've come."
        grid={THREE_UP}
      >
        <BentoTile
          label="Plan"
          caption="Turn the dream into milestones you can actually finish."
          captionAt="top"
          mock={<PlanTileMock />}
        />
        {/* Closes row 1 at lg, two columns wide; at md, Plan's partner. */}
        <BentoTile
          label="Milestones"
          caption="Watch the project come together, one bar per milestone."
          span="lg"
          mock={<MilestonesTileMock />}
        />
        {/* Opens row 2 at lg, two columns wide; at md, the first of two. */}
        <BentoTile
          label="Search"
          caption="Type a few letters and every matching step lights up."
          span="lg"
          mock={<SearchTileMock />}
        />
        <BentoTile
          label="Calendar"
          caption="Put dates on steps and see the month ahead."
          captionAt="top"
          mock={<CalendarTileMock />}
        />
      </FeatureSection>

      <FeatureSection
        heading="Then just today."
        subhead="A short list for today, worked one to-do at a time."
        grid={TWO_UP}
      >
        {/* The hero badge's target; scroll-mt clears the fixed chrome bar. */}
        <BentoTile
          id="today"
          label="Today"
          caption="Ask for a day plan and get the few steps that move it forward."
          captionAt="top"
          inverted
          mock={<TodayTileMock />}
          className="scroll-mt-28"
        />
        <BentoTile
          label="Focus mode"
          caption="Work one to-do at a time, with the next two lined up below."
          mock={<FocusTileMock />}
        />
        {/* Both columns from md up: S2 never grows a third. */}
        <BentoTile
          label="My day"
          caption="Pick your own to-dos for the day, or let the AI pick them."
          captionAt="top"
          span="full"
          mock={<MyDayTileMock />}
        />
      </FeatureSection>

      <FeatureSection
        heading="When the day's done."
        subhead="Write down how it went, and talk it over with the people on your plan."
        grid={TWO_UP}
      >
        <BentoTile
          label="Review"
          caption="Close the day with a few lines on what got done and what slipped."
          mock={<ReviewTileMock />}
        />
        <BentoTile
          label="Notes"
          caption="Write notes with a short summary, and let people on the plan comment."
          captionAt="top"
          mock={<NotesTileMock />}
        />
      </FeatureSection>

      <FeatureSection
        heading="Sketch it out."
        subhead="A board for thinking on paper. Clip what you draw into a plan, right beside its steps."
        grid={THREE_UP}
      >
        {/* Two columns at lg; its paper fills the height Plan drawings sets (R74). */}
        <BentoTile
          label="Drawing board"
          caption="Draw boxes and arrows to work an idea out."
          span="lg"
          mock={<DrawingBoardTileMock />}
        />
        <BentoTile
          label="Plan drawings"
          caption="Clip a drawing into a plan, right next to its steps."
          captionAt="top"
          mock={<PlanDrawingsTileMock />}
        />
      </FeatureSection>
    </>
  );
}
