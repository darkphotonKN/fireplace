import type { ComponentType } from 'react';
import { breakReminder } from '@/lib/breakReminder';
import { pomodoro } from '@/lib/pomodoro';
import BreakReminder from './BreakReminder';
import Pomodoro from './Pomodoro';
import Scratchpad from './Scratchpad';
import TodayTally from './TodayTally';

/**
 * The widget registry (FS-7VZMC R1, R3, R4): the one place the plan page
 * layout (FS-QMRB1) finds a widget. The layout mounts a widget only through
 * `WidgetFrame`, which looks it up here, and calls its `onHidden` when it hides
 * one or reads a layout with one hidden.
 *
 * The ids are what stored layouts hold. They are fixed and never renamed: a
 * renamed id would read as an unknown widget.
 */
export const WIDGET_IDS = ['pomodoro', 'scratchpad', 'today_tally', 'break_reminder'] as const;

export type WidgetId = (typeof WIDGET_IDS)[number];

export function isWidgetId(value: string): value is WidgetId {
  return (WIDGET_IDS as readonly string[]).includes(value);
}

/** All a widget is given: it reads or fetches everything else itself (R2). */
export interface WidgetProps {
  planId: string;
}

export interface WidgetDefinition {
  /** Shown in the widget frame's header, sentence case. */
  title: string;
  component: ComponentType<WidgetProps>;
  /** Stops the widget's running work when the layout hides it (R4). */
  onHidden?: () => void;
}

/** A widget appears here when its slice lands; until then it has no entry. */
const registry: Partial<Record<WidgetId, WidgetDefinition>> = {
  pomodoro: { title: 'Pomodoro', component: Pomodoro, onHidden: pomodoro.pause },
  scratchpad: { title: 'Scratchpad', component: Scratchpad },
  today_tally: { title: 'Today', component: TodayTally },
  break_reminder: { title: 'Break reminder', component: BreakReminder, onHidden: breakReminder.off },
};

/** The widget's definition, or undefined for one not built yet. */
export function getWidget(id: WidgetId): WidgetDefinition | undefined {
  return registry[id];
}
