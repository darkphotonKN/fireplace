'use client';

import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import { FOCUS_RING } from '@/lib/chrome';
import { cn } from '@/lib/utils';

/** Lucide `Sun` in dark (click to go light), `Moon` in light, at the chrome's 1.5 stroke (FS-3YT0H R29). */
export default function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const Icon = theme === 'dark' ? Sun : Moon;

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={cn(
        // A 40px tap target below md, the compact desktop size from md (FS-49CQ2 R17).
        'flex h-10 w-10 shrink-0 items-center justify-center rounded-control text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:h-8 md:w-8',
        FOCUS_RING,
      )}
      title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
    >
      <Icon aria-hidden strokeWidth={1.5} className="h-4 w-4" />
    </button>
  );
}
