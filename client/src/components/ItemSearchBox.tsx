'use client';

import { useRef } from 'react';
import { Search, X } from 'lucide-react';

export interface ItemSearchBoxProps {
  /** The query as typed, untrimmed. */
  value: string;
  /** Every change, typed or cleared; clearing reports ''. */
  onChange: (value: string) => void;
}

/**
 * The Items header's search box (FS-MKX8V R1, R18). Presentational: the query
 * lives with whoever owns the list. A × clears while it holds text and keeps
 * the cursor in the box; Escape clears too. The browser's own cancel glyph is
 * hidden so the × is the one way to clear by pointer.
 */
export function ItemSearchBox({ value, onChange }: ItemSearchBoxProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <label className="flex h-8 w-44 items-center gap-1.5 rounded-md border border-border bg-background pl-2.5 pr-1 focus-within:ring-2 focus-within:ring-ring">
      <Search
        aria-hidden
        strokeWidth={1.75}
        className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
      />
      <input
        ref={inputRef}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && value !== '') {
            e.preventDefault();
            onChange('');
          }
        }}
        placeholder="Search items"
        aria-label="Search items"
        className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:appearance-none"
      />
      {value !== '' && (
        <button
          type="button"
          aria-label="Clear search"
          // Keeps the cursor in the input through the click (R18).
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onChange('');
            inputRef.current?.focus();
          }}
          className="grid h-6 w-6 shrink-0 place-items-center rounded-sm text-muted-foreground outline-none transition-colors hover:text-primary focus-visible:text-primary"
        >
          <X aria-hidden strokeWidth={1.75} className="h-3.5 w-3.5" />
        </button>
      )}
    </label>
  );
}
