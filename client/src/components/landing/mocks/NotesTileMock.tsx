'use client';

import Mock from './Mock';
import { NOTE } from './content';
import { RevealIn } from '../bento/reveal';

/**
 * When Sam's comment slides in, in ms: a beat after the pointer lands, so the
 * note reads first. Plus the module's --reveal-ms it stays inside BentoTile's
 * REVEAL_MS (R36: no delay over 500ms).
 */
const COMMENT_MS = 120;

/** The section labels, as NoteSummaryBlock and NoteComments draw them. */
const LABEL = 'text-xs font-medium uppercase tracking-wide text-muted-foreground';

const { author, text, time } = NOTE.comment;

/**
 * The NOTES tile (FS-XCTMG R33): a note's page, drawn after NotePage,
 * NoteSummaryBlock and NoteComments a size down. The way back to its milestone,
 * the body on note paper, "On the card" over its summary, then "Comments". On
 * reveal a comment from Sam, someone else on the plan, slides in under
 * "Comments": that is plan sharing, shown. Its row is there from the start,
 * invisibly, so the tile's box never changes (R38), and with JS off the note
 * and its summary still read on their own.
 */
export default function NotesTileMock() {
  return (
    <Mock className="space-y-5 rounded-none border-0 border-transparent bg-transparent p-0 shadow-none">
      <div className="space-y-3">
        {/* BackLink, drawn: a span, never a link (mocks are decorative). */}
        <span className="flex items-center text-sm text-muted-foreground">
          <BackArrow />
          Back to {NOTE.milestone}
        </span>
        <p
          data-note-sheet
          className="whitespace-pre-wrap break-words rounded-xl bg-note-paper p-4 text-base leading-7 text-foreground/88"
        >
          {NOTE.body}
        </p>
      </div>

      <div data-note-summary className="space-y-1.5">
        <p className={LABEL}>On the card</p>
        <p className="text-sm leading-6 text-foreground/88">{NOTE.summary}</p>
      </div>

      <div data-note-comments className="space-y-3">
        <p className={LABEL}>Comments</p>
        <ol>
          <RevealIn as="li" delay={COMMENT_MS} className="flex gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/20 text-xs font-medium text-foreground">
              {[...author][0].toUpperCase()}
            </span>
            <span className="block min-w-0 flex-1 space-y-0.5">
              <span className="block text-xs leading-5 text-muted-foreground">
                <span className="font-medium text-foreground">{author}</span>
                {' · '}
                {time}
              </span>
              <span className="block break-words text-sm leading-5 text-foreground/88">{text}</span>
            </span>
          </RevealIn>
        </ol>
      </div>
    </Mock>
  );
}

/** BackLink's arrow, at its size, drawn inline. */
function BackArrow() {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className="mr-1 h-4 w-4 shrink-0">
      <path
        fillRule="evenodd"
        d="M9.707 14.707a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414l4-4a1 1 0 011.414 1.414L7.414 9H15a1 1 0 110 2H7.414l2.293 2.293a1 1 0 010 1.414z"
        clipRule="evenodd"
      />
    </svg>
  );
}
