'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { getProfile } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { FOCUS_RING } from '@/lib/chrome';
import { initials } from '@/lib/initials';
import { cn } from '@/lib/utils';

export default function UserProfile() {
  const [isOpen, setIsOpen] = useState(false);
  const [userName, setUserName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const { signOut } = useAuth();

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    getProfile()
      .then((res) => {
        setUserName(res.displayName || res.name);
      })
      .catch(() => {
        setUserName('User');
      })
      .finally(() => setLoading(false));
  }, []);

  const handleSignOut = () => {
    setIsOpen(false);
    signOut();
  };

  const displayName = loading ? '...' : (userName || 'User');
  // While the name loads the avatar keeps its size and shows no letters (R30).
  const letters = loading ? '' : initials(displayName);

  return (
    <div className="relative z-50 shrink-0" ref={dropdownRef}>
      {/* A round initials avatar named with the user's name, in place of the
          name and chevron (FS-3YT0H R30, N19). It never grows, so a long name
          can't push the bar past a 375px phone (FS-49CQ2 R18). */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          // A 40px tap target below md, the compact desktop size from md (FS-49CQ2 R17).
          'flex h-10 w-10 shrink-0 items-center justify-center rounded-full md:h-8 md:w-8',
          FOCUS_RING,
        )}
      >
        <span className="sr-only">{displayName}</span>
        <span
          aria-hidden
          className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground"
        >
          {letters}
        </span>
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-48 rounded-md shadow-lg bg-popover dark:bg-[#2a2a2a] backdrop-blur-sm border border-foreground/10">
          {/* The name, a plain line above the menu, not one of its items (R5, R30). */}
          <p className="truncate px-4 pb-1 pt-2 text-xs text-muted-foreground">{displayName}</p>
          <div className="pb-1" role="menu" aria-orientation="vertical">
            <Link
              href="/profile"
              className="block px-4 py-2 text-sm text-foreground/80 hover:text-foreground hover:bg-foreground/10"
              role="menuitem"
              onClick={() => setIsOpen(false)}
            >
              Profile
            </Link>
            <button
              onClick={handleSignOut}
              className="block w-full text-left px-4 py-2 text-sm text-foreground/80 hover:text-foreground hover:bg-foreground/10"
              role="menuitem"
            >
              Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
