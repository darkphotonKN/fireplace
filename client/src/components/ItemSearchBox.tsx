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
 *
 * Drawn quiet: a glass and the room it will type into, no border. The whole
 * width is the hit area, so clicking the glass or the space focuses it, and a
 * coral underline draws in from the left (the add bar's) while it has focus
 * or holds a query. It never grows: the space is kept from the start.
 */
export function ItemSearchBox({ value, onChange }: ItemSearchBoxProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <label
      data-has-query={value !== '' || undefined}
      className="group/search relative flex h-8 w-40 cursor-text items-center gap-1.5 pr-1"
    >
      <Search
        aria-hidden
        strokeWidth={1.75}
        className="h-4 w-4 shrink-0 text-foreground/50 transition-colors duration-300 group-hover/search:text-primary group-focus-within/search:text-primary group-data-[has-query]/search:text-primary"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-px origin-left scale-x-0 bg-gradient-to-r from-primary via-primary/60 to-primary/0 transition-transform duration-500 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] group-focus-within/search:scale-x-100 group-data-[has-query]/search:scale-x-100"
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
        className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-transparent placeholder:transition-colors focus:placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:appearance-none"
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
