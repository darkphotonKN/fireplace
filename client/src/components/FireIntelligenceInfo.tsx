'use client';

import { FireIntelligence } from '@/components/FireIntelligence';
import { InfoTooltip } from '@/components/InfoTooltip';

/**
 * The title card's "i": what FireIntelligence reads from this plan, in plain
 * words, in the shared dark note (`InfoTooltip`) the Day plan's "i" uses. It
 * replaced the focus tooltip once the focus itself moved onto the card.
 *
 * Shown as the settings cog is (FS-QMRB1 §Change: Plan settings cog): while
 * the title card is hovered or the "i" has focus, and always on a device with
 * no hover, or it couldn't be found. The title card must be `group/title`.
 * The note lines up with the icon's right edge, so it fits a 375px screen.
 *
 * Every line below has to stay true of insights-service. Today the plan's
 * own fields it reads are only the focus and the plan type (dayplan
 * PlanProfile, insights PlanContext); the name and description never reach a
 * prompt, and drawings are dropped. If a prompt starts reading something new,
 * or stops, change this list with it.
 */
const READS: readonly string[] = [
  'Your focus, and what kind of plan this is',
  "Items and milestones: what's left, done and due",
  "Today so far, and the time you set aside each day",
  'A short summary of each note, for suggestions',
  'On a learning plan, finished topics due for revision',
];

export default function FireIntelligenceInfo() {
  return (
    <InfoTooltip
      label="What FireIntelligence looks at"
      title={
        <>
          What <FireIntelligence /> looks at
        </>
      }
      align="end"
      className="opacity-0 transition-opacity focus-within:opacity-100 group-hover/title:opacity-100 [@media(hover:none)]:opacity-100"
      buttonClassName="p-2 hover:bg-foreground/10"
    >
      <p>Only when you ask for a day plan or suggestions, and only this plan:</p>
      <ul className="mt-2 space-y-1">
        {READS.map((line) => (
          <li key={line} className="flex gap-2">
            <span
              aria-hidden
              className="mt-[0.4rem] h-1 w-1 flex-none rounded-full bg-primary"
            />
            <span>{line}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2">
        The plan&apos;s name, description and drawings, and your other plans,
        stay out of it.
      </p>
    </InfoTooltip>
  );
}
