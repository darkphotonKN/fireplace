'use client';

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

/**
 * The feature tiles, after the hero (FS-XCTMG R9, R10). One column, then two at
 * md, then three at lg. Placement is DOM order alone: no `grid-flow-dense`, no
 * `order-*`, so the tab order is the order the eye reads. Wide tiles say so
 * with BentoTile's `span`, not with placement here.
 *
 * Nine tiles (R30, R31), every cell filled:
 *
 *   md (2 cols)                 lg (3 cols)
 *   PLAN · TODAY                PLAN · TODAY · REVIEW
 *   REVIEW · MILESTONES         MILESTONES (lg) · CALENDAR
 *   CALENDAR (md, both cols)    FOCUS MODE · MY DAY (lg)
 *   FOCUS MODE · MY DAY         SEARCH (lg) · NOTES
 *   SEARCH · NOTES
 *
 * The new four go after CALENDAR in that order: Focus mode and Notes take no
 * span, My day and Search take `lg`. `lg` is one column at md, so the md rows
 * fall out of DOM order alone; no class here changes.
 *
 * Every tile passes a `caption` (R32): product copy, kept beside its label and
 * never in `mocks/content.ts`, held to R35's rule by the grid's caption test.
 *
 * Inside `Section`, so the grid rises in with `riseIn` like every other beat.
 * Never parallaxed (R21): nothing here sits in a `ParallaxLayer`.
 */
export default function BentoGrid() {
  return (
    <Section>
      <div data-bento-grid className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        <BentoTile
          label="Plan"
          caption="Break a big goal into milestones, then tick off the steps."
          mock={<PlanTileMock />}
        />
        {/* The hero badge's target; scroll-mt clears the fixed chrome bar. */}
        <BentoTile
          id="today"
          label="Today"
          caption="Ask for a day plan and get a short list of what to do."
          inverted
          mock={<TodayTileMock />}
          className="scroll-mt-28"
        />
        <BentoTile
          label="Review"
          caption="Close the day with a few lines on what got done and what slipped."
          mock={<ReviewTileMock />}
        />
        {/* Row 2 at lg: two columns of three; one of two at md. */}
        <BentoTile
          label="Milestones"
          caption="See how far the whole plan has come, one bar per milestone."
          span="lg"
          mock={<MilestonesTileMock />}
        />
        {/* Closes row 2 at lg; at md the fifth tile fills its own row, no orphan cell. */}
        <BentoTile
          label="Calendar"
          caption="Put dates on steps and see the month ahead."
          span="md"
          mock={<CalendarTileMock />}
        />
        {/* Row 3 opens: one column of three at lg, the first of two at md. */}
        <BentoTile
          label="Focus mode"
          caption="Work one to-do at a time, with the next two lined up below."
          mock={<FocusTileMock />}
        />
        {/* Closes row 3 at lg, two columns wide; at md it pairs with Focus mode. */}
        <BentoTile
          label="My day"
          caption="Pick your own to-dos for the day, or let the AI pick them."
          span="lg"
          mock={<MyDayTileMock />}
        />
        {/* Row 4 opens at lg, two columns wide; at md the first of two. */}
        <BentoTile
          label="Search"
          caption="Type a few letters and every matching step lights up."
          span="lg"
          mock={<SearchTileMock />}
        />
        {/* Closes row 4 at lg beside Search; at md it pairs with Search. The last cell. */}
        <BentoTile
          label="Notes"
          caption="Write notes with a short summary, and let people on the plan comment."
          mock={<NotesTileMock />}
        />
      </div>
    </Section>
  );
}
