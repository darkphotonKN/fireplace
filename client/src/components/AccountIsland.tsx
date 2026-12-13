'use client';

import { House, Shapes } from 'lucide-react';
import TopBarPlace from './TopBarPlace';
import ThemeToggle from './ThemeToggle';
import UserProfile from './UserProfile';
import { cn } from '@/lib/utils';

/** Said on the board item here, where the page under it is a drawing too, but not the board. */
export const BOARD_HINT = 'Your own board: a separate canvas from this plan drawing';

/**
 * The top bar's right side for a page that has no top bar, the plan drawing (variant C): Home,
 * the board item, the theme and the account, in that order (FS-3YT0H R6), as icons. The board
 * item stays, so `/board` is still one click from here (FS-KP5R3 R25), with a hint
 * that it isn't the drawing on screen.
 */
export default function AccountIsland({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-center gap-0.5', className)}>
      <TopBarPlace href="/" label="Home" icon={House} iconOnly />
      <TopBarPlace href="/board" label="Drawing board" icon={Shapes} iconOnly hint={BOARD_HINT} />
      <ThemeToggle />
      <UserProfile />
    </div>
  );
}
