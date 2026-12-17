'use client';

import Mock from './Mock';
import MilestoneCard from './MilestoneCard';
import { DATABASE_MILESTONE, MICROSERVICES_MILESTONE, PLAN_TITLE } from './content';

/** Steps a card shows at start, and how many more arrive on reveal. */
const SHOWN = 3;
const ARRIVING = 1;

/**
 * The PLAN tile (FS-XCTMG R15, R69): the Database and Microservices milestone
 * cards, drawn as the plan's grid draws them today. On reveal the first open
 * Database step ticks, its count cross-fades 1/5 → 2/5 and its bar fills to
 * match, and one more step arrives in each card.
 */
export default function PlanTileMock() {
  return (
    <Mock className="space-y-3 rounded-none border-0 bg-transparent p-0 shadow-none">
      <p className="text-sm font-medium text-foreground/60">{PLAN_TITLE}</p>
      <MilestoneCard milestone={DATABASE_MILESTONE} shown={SHOWN} arriving={ARRIVING} ticks />
      <MilestoneCard milestone={MICROSERVICES_MILESTONE} shown={SHOWN} arriving={ARRIVING} />
    </Mock>
  );
}
