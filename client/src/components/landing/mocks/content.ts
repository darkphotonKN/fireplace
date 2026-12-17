/**
 * The tour's invented content, in one place.
 *
 * Shared so every tile tells **one** story rather than five unrelated
 * screenshots: the step the PLAN tile ticks is the same step the other tiles
 * count, so start-state counts agree wherever they appear (FS-XCTMG R14).
 *
 * Concrete enough to be recognisable, vague enough to age well. No personal
 * data beyond the persona's name, no long notes.
 */

/** The visitor's stand-in. A name only. */
export const PERSONA_NAME = 'Chris Anderson';

export const PLAN_TITLE = 'Learn microservices';

export interface MockStep {
  label: string;
  done: boolean;
}

export interface MockMilestone {
  title: string;
  steps: readonly MockStep[];
}

export const DATABASE_MILESTONE: MockMilestone = {
  title: 'Database',
  steps: [
    { label: 'SQL Tools Drill Basics', done: true },
    { label: 'SQL Tools Drill Practice', done: false },
    { label: 'Advanced SQL Queries Practice', done: false },
    { label: 'Migration strategies', done: false },
    { label: 'Indexes and query plans', done: false },
  ],
};

export const MICROSERVICES_MILESTONE: MockMilestone = {
  title: 'Microservices',
  steps: [
    { label: 'Saga in microservices', done: true },
    { label: 'Message Queue benefits', done: true },
    { label: 'Ordering problem review', done: true },
    { label: 'gRPC connection load balancing', done: true },
    { label: 'RabbitMQ prefetch', done: true },
    { label: 'DLQ setup', done: false },
    { label: 'gRPC deadline propagation', done: true },
    { label: 'Kafka review', done: false },
  ],
};

/**
 * Done and total, derived from the flags rather than typed beside them, so a
 * count shown on a tile can never disagree with the steps it summarises.
 */
export function progressOf(milestone: MockMilestone): { done: number; total: number } {
  return {
    done: milestone.steps.filter((step) => step.done).length,
    total: milestone.steps.length,
  };
}

/** One Day plan entry: an open step to work on today (FS-XCTMG R15, TODAY). */
export interface MockDayEntry {
  /** The step's label, as its milestone lists it. */
  step: string;
  milestone: string;
  /** The AI's one-line reason, kept short. */
  reason: string;
  /** Rough estimate, as the Day plan shows it ("~30 min"). */
  minutes: number;
  /**
   * The day tick, "done for today", already on at start. Not the step's
   * `done`: the step stays open, so PLAN's counts are untouched.
   */
  ticked: boolean;
}

export interface MockDayGroup {
  label: string;
  entries: readonly MockDayEntry[];
}

/**
 * An entry for one of `milestone`'s open steps. Throws at import if the step
 * is missing or already done, so the Day plan can only ever suggest work the
 * PLAN tile still shows as open.
 */
function entryFor(
  milestone: MockMilestone,
  step: string,
  rest: Omit<MockDayEntry, 'step' | 'milestone'>
): MockDayEntry {
  if (!milestone.steps.some((s) => s.label === step && !s.done)) {
    throw new Error(`"${step}" is not an open step of ${milestone.title}`);
  }
  return { step, milestone: milestone.title, ...rest };
}

/** The day the Day plan is for. A weekday only, so it never dates the page. */
export const DAY_LABEL = 'Tuesday';

/** Today's Day plan: a few open steps, grouped, one already ticked. */
export const DAY_PLAN: readonly MockDayGroup[] = [
  {
    label: 'Deep focus',
    entries: [
      entryFor(DATABASE_MILESTONE, 'SQL Tools Drill Practice', {
        reason: 'Builds on yesterday’s basics',
        minutes: 45,
        ticked: true,
      }),
      entryFor(DATABASE_MILESTONE, 'Advanced SQL Queries Practice', {
        reason: 'Next in Database',
        minutes: 30,
        ticked: false,
      }),
    ],
  },
  {
    label: 'Quick wins',
    entries: [
      entryFor(MICROSERVICES_MILESTONE, 'DLQ setup', {
        reason: 'One of two left in Microservices',
        minutes: 20,
        ticked: false,
      }),
      entryFor(MICROSERVICES_MILESTONE, 'Kafka review', {
        reason: 'Pairs with RabbitMQ prefetch',
        minutes: 15,
        ticked: false,
      }),
    ],
  },
];

/**
 * One moment of Focus mode (FS-BQ6GA): the eyebrow and "k of N" over the
 * current to-do, and the focus queue, the current to-do first.
 */
export interface MockFocusState {
  eyebrow: string;
  count: string;
  queue: readonly MockDayEntry[];
}

/**
 * Focus mode's start and end on a Day plan (FS-XCTMG R34), read from its ticks,
 * never typed beside them: the queue is the unticked entries in plan order, the
 * counter "k of N" with N the entries and k the ticked ones plus one, and the
 * eyebrow "Start here" until something is ticked, then "Now" (FS-BQ6GA R43).
 * The end is the start with the current to-do ticked. Throws if that leaves no
 * next to-do to slide in, so the tile always has one.
 */
export function focusOf(plan: readonly MockDayGroup[]): { start: MockFocusState; end: MockFocusState } {
  const entries = plan.flatMap((group) => group.entries);
  const at = (ticked: number, queue: readonly MockDayEntry[]): MockFocusState => ({
    eyebrow: ticked === 0 ? 'Start here' : 'Now',
    count: `${ticked + 1} of ${entries.length}`,
    queue,
  });
  const queue = entries.filter((entry) => !entry.ticked);
  if (queue.length < 2) throw new Error('Focus mode needs a current to-do and one after it');
  const ticked = entries.length - queue.length;
  return { start: at(ticked, queue), end: at(ticked + 1, queue.slice(1)) };
}

/** Focus mode on the TODAY tile's Tuesday, in its Up next style (R33). */
export const FOCUS = focusOf(DAY_PLAN);

/**
 * The AI's name, drawn once by the MY DAY mock
 * (FS-XCTMG R34, Known tensions 6): mocks can't import the product's
 * FireIntelligence component, so the spelling lives here instead.
 */
export const AI_NAME = 'FireIntelligence';

/**
 * One My day entry: a step picked by hand. No reason, no minutes, no tick
 * (FS-QVWTD R30): those are FireIntelligence's.
 */
export interface MockMyDayEntry {
  step: string;
  milestone: string;
}

/**
 * My day's start and the entry picked on reveal (FS-XCTMG R34), each named by
 * step. Throws at import if a step isn't an open step of the plan, or is picked
 * twice, so My day can only hold work the PLAN tile still shows as open.
 */
export function myDayOf(
  start: readonly string[],
  picked: string
): { start: readonly MockMyDayEntry[]; picked: MockMyDayEntry } {
  const open = (step: string): MockMyDayEntry => {
    const milestone = [DATABASE_MILESTONE, MICROSERVICES_MILESTONE].find((m) =>
      m.steps.some((s) => s.label === step && !s.done)
    );
    if (!milestone) throw new Error(`"${step}" is not an open step of ${PLAN_TITLE}`);
    return { step, milestone: milestone.title };
  };
  if (start.includes(picked)) throw new Error(`"${picked}" is already in My day`);
  return { start: start.map(open), picked: open(picked) };
}

/** My day on the same Tuesday, picked by hand beside FireIntelligence's plan. */
export const MY_DAY = myDayOf(['DLQ setup', 'Migration strategies'], 'Indexes and query plans');

/** The query the SEARCH tile types out. */
export const SEARCH_QUERY = 'grpc';

/** A search over the plan: the query, the one card it leaves, and its matching steps. */
export interface MockSearch {
  query: string;
  milestone: MockMilestone;
  /** The matching steps' labels, in plan order. */
  matches: readonly string[];
}

/**
 * The steps `query` matches (FS-XCTMG R34): computed from the plan's step
 * labels, case-insensitive substring as FS-MKX8V's exact match reads, never
 * listed by hand. Throws at import if the query is empty, matches nothing, or
 * matches a step outside Microservices, since the tile draws only that card.
 */
export function searchOf(query: string): MockSearch {
  const q = query.trim().toLowerCase();
  if (!q) throw new Error('The search query is empty');
  const matching = (m: MockMilestone) =>
    m.steps.filter((s) => s.label.toLowerCase().includes(q)).map((s) => s.label);
  const elsewhere = matching(DATABASE_MILESTONE);
  if (elsewhere.length > 0) {
    throw new Error(`"${query}" matches "${elsewhere[0]}", outside ${MICROSERVICES_MILESTONE.title}`);
  }
  const matches = matching(MICROSERVICES_MILESTONE);
  if (matches.length === 0) throw new Error(`"${query}" matches no step of ${PLAN_TITLE}`);
  return { query, milestone: MICROSERVICES_MILESTONE, matches };
}

/** The SEARCH tile's query, over the plan the PLAN tile shows. */
export const SEARCH = searchOf(SEARCH_QUERY);

/** Who wrote a review message: the persona, or Fireplace replying. */
export type MockReviewSpeaker = 'persona' | 'fireplace';

export interface MockReviewMessage {
  from: MockReviewSpeaker;
  text: string;
}

/**
 * The longest a review bubble may run: two lines in the REVIEW tile's narrowest
 * bubble. That is the single-column tile at a 320px phone (narrower than a third
 * of the lg grid at 1024px), where the bubble takes the tile's full 222px with
 * 14px text and 12px side padding (ReviewTileMock, below `sm`): about 34 Lora
 * characters a line, so two lines less one long word of wrap slack. Measured.
 * Longer would be a note, and the tour carries no long notes.
 */
export const REVIEW_BUBBLE_MAX_CHARS = 56;

/**
 * A Day plan entry's step, by name. Throws at import if `step` is not in
 * DAY_PLAN, so the review can only talk about the day the TODAY tile plans.
 */
function dayStep(step: string): string {
  if (!DAY_PLAN.some((group) => group.entries.some((entry) => entry.step === step))) {
    throw new Error(`"${step}" is not in the ${DAY_LABEL} Day plan`);
  }
  return step;
}

/**
 * The end-of-day review of that same Tuesday (FS-XCTMG R15, REVIEW): Chris's
 * note and one reply at start; `next` is the reply that slides in on reveal.
 */
export const REVIEW_THREAD: {
  start: readonly MockReviewMessage[];
  next: MockReviewMessage;
} = {
  start: [
    {
      from: 'persona',
      text: `Finished ${dayStep('SQL Tools Drill Practice')}. ${dayStep('DLQ setup')} slipped.`,
    },
    { from: 'fireplace', text: 'Good deep-focus block on the SQL drills.' },
  ],
  next: { from: 'fireplace', text: `I’ve put ${dayStep('DLQ setup')} first in tomorrow’s plan.` },
};

/** The longest a note's body may run: a few lines on paper, never a long note (R14). */
export const NOTE_BODY_MAX_CHARS = 140;

/** The longest a note's summary may run: one line or two "On the card". */
export const NOTE_SUMMARY_MAX_CHARS = 60;

/** A comment on a note, from someone on the plan (FS-65B3N). */
export interface MockNoteComment {
  /** An invented first name, never the persona's. */
  author: string;
  text: string;
  /** Relative, so the page never dates itself. */
  time: string;
}

/** A note under a milestone, its summary, and the comment that arrives on reveal. */
export interface MockNote {
  milestone: string;
  body: string;
  summary: string;
  comment: MockNoteComment;
}

/**
 * A note under `milestone` (FS-XCTMG R34). Throws at import if the body is
 * empty or long, if the summary is long or no shorter than the body, if the
 * comment would overflow a review bubble, or if its author is anything but an
 * invented first name: no full name, and never the persona.
 */
export function noteOf({
  milestone,
  body,
  summary,
  comment,
}: Omit<MockNote, 'milestone'> & { milestone: MockMilestone }): MockNote {
  if (!body.trim()) throw new Error('The note body is empty');
  if (body.length > NOTE_BODY_MAX_CHARS) {
    throw new Error(`The note body runs ${body.length} characters, over ${NOTE_BODY_MAX_CHARS}`);
  }
  if (summary.length > NOTE_SUMMARY_MAX_CHARS) {
    throw new Error(`The note summary runs ${summary.length} characters, over ${NOTE_SUMMARY_MAX_CHARS}`);
  }
  if (summary.length >= body.length) throw new Error('The note summary is not shorter than its body');
  if (comment.text.length > REVIEW_BUBBLE_MAX_CHARS) {
    throw new Error(`The comment runs ${comment.text.length} characters, over ${REVIEW_BUBBLE_MAX_CHARS}`);
  }
  if (!/^\p{Lu}\p{Ll}+$/u.test(comment.author)) {
    throw new Error(`"${comment.author}" is not a first name only`);
  }
  if (PERSONA_NAME.split(' ').includes(comment.author)) {
    throw new Error(`"${comment.author}" is the persona, not another member of the plan`);
  }
  return { milestone: milestone.title, body, summary, comment };
}

/**
 * The NOTES tile's note (FS-XCTMG R33): Chris's note on the DLQ step the Day
 * plan and the review keep coming back to, and a comment from Sam, someone
 * else on the plan. Never counted: no step's `done` changes, so 6/8 holds.
 */
export const NOTE = noteOf({
  milestone: MICROSERVICES_MILESTONE,
  body: 'Retry three times, then park the message on the DLQ. Alert on queue depth, not on every failure.',
  summary: 'Three retries, then the DLQ. Alert on depth.',
  comment: { author: 'Sam', text: 'We set the retry cap per queue. Worth doing here too.', time: 'just now' },
});

/** One segment of the plan's progress strip: a milestone, by its counts only. */
export interface MockStripMilestone {
  title: string;
  done: number;
  total: number;
}

/** A milestone the PLAN tile shows in full, read through its own steps. */
function stripOf(milestone: MockMilestone): MockStripMilestone {
  return { title: milestone.title, ...progressOf(milestone) };
}

/**
 * Every milestone of Learn microservices, in plan order (FS-XCTMG R15,
 * MILESTONES). The early ones are closed, Database and Microservices are the
 * two the PLAN tile has open, and the rest are still ahead.
 */
export const PLAN_MILESTONES: readonly MockStripMilestone[] = [
  { title: 'HTTP and REST', done: 4, total: 4 },
  { title: 'Go fundamentals', done: 6, total: 6 },
  { title: 'Docker basics', done: 3, total: 3 },
  { title: 'Service boundaries', done: 4, total: 4 },
  stripOf(DATABASE_MILESTONE),
  stripOf(MICROSERVICES_MILESTONE),
  { title: 'API gateway', done: 0, total: 5 },
  { title: 'Auth and tokens', done: 0, total: 4 },
  { title: 'Caching', done: 0, total: 3 },
  { title: 'Observability', done: 0, total: 4 },
  { title: 'Resilience patterns', done: 0, total: 3 },
  { title: 'CI/CD', done: 0, total: 4 },
  { title: 'Kubernetes', done: 0, total: 6 },
  { title: 'Capstone project', done: 0, total: 5 },
];

/** The longest a box label may run: it sits on one line inside its box (R67). */
export const DIAGRAM_LABEL_MAX_CHARS = 16;

/** The longest the hand note may run: two short lines beside the boxes (R67). */
export const DIAGRAM_NOTE_MAX_CHARS = 28;

/**
 * The longest one line of the hand note may run once split (noteLinesOf): it
 * sits centred on the diagram's second column, a box wide. ServiceDiagram sets
 * the note at 20 viewBox units in a 132-unit column; the Plain stack it falls
 * back to runs about half an em (10 units) a character, so 13 characters keep
 * a line inside the column in either face.
 */
export const DIAGRAM_NOTE_LINE_MAX_CHARS = 13;

/**
 * The hand note on two lines, split at the space nearest its middle, so it
 * sits a box wide beside the boxes. One line if it has no space. ServiceDiagram
 * draws these lines and drawingOf measures them, so the guard checks what shows.
 */
export function noteLinesOf(note: string): string[] {
  const middle = note.length / 2;
  let at = -1;
  for (let i = note.indexOf(' '); i !== -1; i = note.indexOf(' ', i + 1)) {
    if (at === -1 || Math.abs(i - middle) < Math.abs(at - middle)) at = i;
  }
  return at === -1 ? [note] : [note.slice(0, at), note.slice(at + 1)];
}

/**
 * What a drawing shows (FS-XCTMG R65): boxes joined by arrows, one after the
 * next, a hand note beside them, and the box the reveal adds, with the box its
 * arrow leaves from.
 */
export interface MockDiagram {
  /** The boxes on the board from the start, in order, each arrowed to the next. */
  boxes: readonly string[];
  note: string;
  arriving: { label: string; from: string };
}

/**
 * A drawing in the plan (FS-KP5R3): made on the board and clipped in, it sits
 * after a milestone in plan order. Never counted in progress, so no step's
 * `done` and no count anywhere changes because of it.
 */
export interface MockDrawing {
  title: string;
  /** The title of the milestone it follows in plan order. */
  follows: string;
  diagram: MockDiagram;
}

/**
 * A drawing in Learn microservices (FS-XCTMG R67). Throws at import if the
 * milestone it follows is not one of PLAN_MILESTONES, so it can only sit beside
 * a card the tiles show; if it has fewer than two start boxes (the note's row
 * is placed off the arriving box's neighbour); if a box label is empty or too
 * long for its box; if the note, or one of its lines, is too long to sit
 * beside them; if two boxes share a label; or if the arriving arrow leaves
 * from a box that isn't on the board at the start.
 */
export function drawingOf(drawing: MockDrawing): MockDrawing {
  if (!PLAN_MILESTONES.some((m) => m.title === drawing.follows)) {
    throw new Error(`"${drawing.follows}" is not a milestone of ${PLAN_TITLE}`);
  }
  const { boxes, note, arriving } = drawing.diagram;
  if (boxes.length < 2) {
    throw new Error(`The diagram has ${boxes.length} start box(es); it needs at least two boxes`);
  }
  const labels = [...boxes, arriving.label];
  for (const label of labels) {
    if (!label.trim()) throw new Error('A box label is empty');
    if (label.length > DIAGRAM_LABEL_MAX_CHARS) {
      throw new Error(`"${label}" runs ${label.length} characters, over ${DIAGRAM_LABEL_MAX_CHARS}`);
    }
  }
  const twice = labels.find((label, i) => labels.indexOf(label) !== i);
  if (twice !== undefined) throw new Error(`The diagram has a box "${twice}" twice`);
  if (note.length > DIAGRAM_NOTE_MAX_CHARS) {
    throw new Error(`The note runs ${note.length} characters, over ${DIAGRAM_NOTE_MAX_CHARS}`);
  }
  for (const line of noteLinesOf(note)) {
    if (line.length > DIAGRAM_NOTE_LINE_MAX_CHARS) {
      throw new Error(
        `The note line "${line}" runs ${line.length} characters, over ${DIAGRAM_NOTE_LINE_MAX_CHARS}`
      );
    }
  }
  if (!boxes.includes(arriving.from)) {
    throw new Error(`"${arriving.from}" is not a start box, so the arriving arrow has nowhere to leave from`);
  }
  return drawing;
}

/**
 * The plan's one drawing: the service map, clipped in after Microservices. Its
 * note is the decision the NOTES tile writes up ("Three retries, then the
 * DLQ"), and the queue it adds is the one the Microservices steps are about.
 */
export const SERVICE_MAP = drawingOf({
  title: 'Service map',
  follows: MICROSERVICES_MILESTONE.title,
  diagram: {
    boxes: ['API gateway', 'Plan service', 'Postgres'],
    note: '3 retries, then the DLQ',
    arriving: { label: 'Message queue', from: 'Plan service' },
  },
});

/** Every drawing in the plan. Its length is SEARCH's "Drawings N" count (R71). */
export const PLAN_DRAWINGS: readonly MockDrawing[] = [SERVICE_MAP];

/**
 * The month the CALENDAR tile shows (FS-XCTMG R15). Fixed and invented, never
 * read from the clock, so server and client render the same grid and the page
 * never dates itself. A name with no year; `firstWeekday` is 0 for Sunday.
 * A 28-day month starting on a Sunday fills exactly four week rows.
 */
export const CALENDAR_MONTH = { name: 'February', firstWeekday: 0, days: 28 } as const;

/** One dated item on the month: a step, over a run of days in one week row. */
export interface MockCalendarItem {
  step: string;
  milestone: string;
  /** First and last day of the month the item covers, inclusive. */
  start: number;
  end: number;
  /** The step's own `done`, so the calendar agrees with the PLAN tile. */
  done: boolean;
}

/**
 * A dated item for one of `milestone`'s steps, done or open as the step is.
 * Throws at import if the step is missing, so the calendar can only show work
 * the PLAN tile lists.
 */
function datedStep(milestone: MockMilestone, step: string, start: number, end: number): MockCalendarItem {
  const found = milestone.steps.find((s) => s.label === step);
  if (!found) throw new Error(`"${step}" is not a step of ${milestone.title}`);
  return { step, milestone: milestone.title, start, end, done: found.done };
}

/** The day that lights up on reveal: the Tuesday of the Day plan (DAY_LABEL). */
export const CALENDAR_HIGHLIGHT = 17;

/**
 * The month's dated work, one item per week row, in reading order: two
 * Microservices steps already done, the Day plan's Tuesday, and what is next.
 */
export const CALENDAR_ITEMS: readonly MockCalendarItem[] = [
  datedStep(MICROSERVICES_MILESTONE, 'Ordering problem review', 3, 5),
  datedStep(MICROSERVICES_MILESTONE, 'gRPC deadline propagation', 10, 13),
  datedStep(DATABASE_MILESTONE, 'SQL Tools Drill Practice', CALENDAR_HIGHLIGHT, 20),
  datedStep(DATABASE_MILESTONE, 'Migration strategies', 24, 27),
];

/** The week, Sunday first, as CALENDAR_MONTH's `firstWeekday` counts it. */
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

/** The weekday a day of CALENDAR_MONTH falls on. */
export function weekdayOf(day: number): string {
  return WEEKDAYS[(CALENDAR_MONTH.firstWeekday + day - 1) % 7];
}

/** One row of a day's agenda: a step, by name, and whether it is done. */
export interface MockAgendaRow {
  step: string;
  milestone: string;
  done: boolean;
}

/** The most rows the CALENDAR tile's agenda shows: a short block, never a list. */
export const CALENDAR_AGENDA_MAX_ROWS = 3;

/**
 * The agenda for `day` (FS-XCTMG R74's block on the floor): headed "Tue 17",
 * the work dated across that day first, then the Day plan's entries, each step
 * once, at most CALENDAR_AGENDA_MAX_ROWS. Read from CALENDAR_ITEMS and DAY_PLAN,
 * never typed beside them. Throws at import if `day` isn't the Day plan's
 * weekday, since the Day plan is that day's, or if nothing is dated on it.
 */
export function agendaOf(
  day: number,
  items: readonly MockCalendarItem[] = CALENDAR_ITEMS
): { label: string; rows: readonly MockAgendaRow[] } {
  const weekday = weekdayOf(day);
  if (weekday !== DAY_LABEL) {
    throw new Error(`${CALENDAR_MONTH.name} ${day} is a ${weekday}, not the Day plan's ${DAY_LABEL}`);
  }
  const dated = items.filter((item) => item.start <= day && day <= item.end);
  if (dated.length === 0) throw new Error(`Nothing is dated on ${CALENDAR_MONTH.name} ${day}`);
  // Day plan entries are open steps by construction (entryFor).
  const planned = DAY_PLAN.flatMap((group) => group.entries).map(({ step, milestone }) => ({
    step,
    milestone,
    done: false,
  }));
  const rows = [...dated.map(({ step, milestone, done }) => ({ step, milestone, done })), ...planned]
    .filter((row, i, all) => all.findIndex((other) => other.step === row.step) === i)
    .slice(0, CALENDAR_AGENDA_MAX_ROWS);
  return { label: `${weekday.slice(0, 3)} ${day}`, rows };
}

/** The highlighted Tuesday's agenda, under the month on the CALENDAR tile. */
export const CALENDAR_AGENDA = agendaOf(CALENDAR_HIGHLIGHT);
