/**
 * The AI's name, FireIntelligence™ (FS-QVWTD D1, R23): one word, always with
 * its mark, and only ever rendered here so the spelling and the ™ never drift.
 * Views never type the name out themselves.
 *
 * The ™ is a small raised mark, hidden from assistive tech: the name is read
 * as "FireIntelligence", not "FireIntelligence trade mark", every time it
 * appears.
 */
export function FireIntelligence() {
  return (
    <span className="whitespace-nowrap">
      FireIntelligence
      <sup aria-hidden className="ml-px align-super text-[0.6em] leading-none">
        ™
      </sup>
    </span>
  );
}
