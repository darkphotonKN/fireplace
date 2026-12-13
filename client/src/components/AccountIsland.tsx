'use client';

import { House, Shapes } from 'lucide-react';
import TopBarPlace from './TopBarPlace';
import ThemeToggle from './ThemeToggle';
import UserProfile from './UserProfile';
import { cn } from '@/lib/utils';

/**
 * The top bar's right side for a page that has no top bar, the plan drawing (variant C): Home,
 * the board item, the theme and the account, in that order (FS-3YT0H R6), as icons. The board
 * item stays, so `/board` is still one click from here (FS-KP5R3 R25).
 */
export default function AccountIsland({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-center gap-0.5', className)}>
      <TopBarPlace href="/" label="Home" icon={House} iconOnly />
      <TopBarPlace href="/board" label="Drawing board" icon={Shapes} iconOnly />
      <ThemeToggle />
      <UserProfile />
    </div>
  );
}
