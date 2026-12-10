'use client';

import type { RefObject } from 'react';
import { RESET_HOURS, resetHourLabel } from '@/lib/dayPlan';
import { OptionDropdown } from '@/components/OptionDropdown';

const HOUR_OPTIONS = RESET_HOURS.map((h) => ({ value: h, label: resetHourLabel(h) }));

/**
 * The Daily reset block's New day starts at (FS-KK5FT R67–R71): the shared
 * options dropdown over the 13 reset hours (FS-BQ6GA R68). Only a different
 * hour reaches `onChoose`.
 */
export function HourDropdown({
  hour,
  ...rest
}: {
  hour: number;
  disabled: boolean;
  /** The id of the visible label. */
  labelledBy: string;
  /** Takes focus when `disabled` closes the list while it has focus. */
  fallbackFocusRef?: RefObject<HTMLElement | null>;
  onChoose: (hour: number) => void;
}) {
  return <OptionDropdown options={HOUR_OPTIONS} value={hour} {...rest} />;
}
