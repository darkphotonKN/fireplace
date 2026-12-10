'use client';

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

/** One choice in an `OptionDropdown`: the value it stands for, and its text. */
export interface DropdownOption<T> {
  value: T;
  label: string;
}

/**
 * A button that opens a listbox of its options below itself, inside its
 * block's own layout (FS-KK5FT R67–R71, generalised by FS-BQ6GA R68): the
 * Daily reset block's hours and the Focus style block's styles. The native
 * select it replaces popped its menu over itself on macOS.
 *
 * While open, focus sits on the list and `aria-activedescendant` names the
 * active row. Escape and a `mousedown` outside close it through `document`
 * listeners that exist only while it is open, as `ItemActions`' menu does.
 * Only a different value reaches `onChoose`.
 */
export function OptionDropdown<T extends string | number>({
  options,
  value,
  disabled,
  labelledBy,
  fallbackFocusRef,
  onChoose,
}: {
  options: readonly DropdownOption<T>[];
  value: T;
  disabled: boolean;
  /** The id of the visible label. */
  labelledBy: string;
  /** Takes focus when `disabled` closes the list while it has focus. */
  fallbackFocusRef?: RefObject<HTMLElement | null>;
  onChoose: (value: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const id = useId();
  const valueId = `${id}-value`;
  const optionId = (i: number) => `${id}-option-${i}`;
  const last = options.length - 1;
  const selectedIndex = options.findIndex((o) => o.value === value);

  // Disabling the dropdown while the list is open closes it (FS-KK5FT R71).
  // The disabled trigger can't take focus back, so if the list had it, it goes
  // to `fallbackFocusRef` rather than dropping to the page. A layout effect,
  // not a render-time close, so the list is still mounted to ask.
  useLayoutEffect(() => {
    if (!disabled || !open) return;
    const hadFocus = listRef.current?.contains(document.activeElement);
    setOpen(false);
    if (hadFocus) fallbackFocusRef?.current?.focus();
  }, [disabled, open, fallbackFocusRef]);

  const show = () => {
    setActive(Math.max(0, selectedIndex));
    setOpen(true);
  };

  const close = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
  }, []);

  const choose = (i: number) => {
    const next = options[i].value;
    if (next !== value) onChoose(next);
    close();
  };

  // Focus moves to the list as it opens.
  useLayoutEffect(() => {
    if (open) listRef.current?.focus({ preventScroll: true });
  }, [open]);

  // The active row, the selected one on opening, stays in view.
  useLayoutEffect(() => {
    const list = listRef.current;
    const row = list?.children[active] as HTMLElement | undefined;
    if (!open || !list || !row) return;
    if (row.offsetTop < list.scrollTop) {
      list.scrollTop = row.offsetTop;
    } else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
    }
  }, [open, active]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (listRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close]);

  const onTriggerKey = (e: React.KeyboardEvent) => {
    if (['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault();
      show();
    }
  };

  // Opening is keydown-driven, so Space's keyup does nothing here. A choice
  // made with Space hands focus to the trigger before the key is released,
  // and Firefox would click the trigger on that keyup, opening the list again.
  const onTriggerKeyUp = (e: React.KeyboardEvent) => {
    if (e.key === ' ') e.preventDefault();
  };

  const onListKey = (e: React.KeyboardEvent) => {
    // No wrap at the ends and no type-ahead (S26).
    const moves: Record<string, number> = {
      ArrowDown: Math.min(active + 1, last),
      ArrowUp: Math.max(active - 1, 0),
      Home: 0,
      End: last,
    };
    if (e.key in moves) {
      e.preventDefault();
      setActive(moves[e.key]);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      choose(active);
    }
  };

  // Tab, Shift+Tab back to the trigger, or anything else that takes focus
  // away closes the list and leaves focus where it went. A press on the
  // trigger or a row never blurs the list: both prevent the mousedown.
  const onListBlur = () => setOpen(false);

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        // Named by the label and the shown value only, never by the trigger
        // itself: it also holds every option's hidden sizing label, which an
        // engine that follows labelledby into hidden content would read out.
        aria-labelledby={`${labelledBy} ${valueId}`}
        // While open, a press on the trigger or the list must not move focus:
        // Safari focuses no button on a click, so the list would blur, close,
        // and the click would open it again.
        onMouseDown={(e) => open && e.preventDefault()}
        onClick={() => (open ? close() : show())}
        onKeyDown={onTriggerKey}
        onKeyUp={onTriggerKeyUp}
        className="inline-flex items-center gap-2 rounded-control border border-foreground/10 bg-background py-1.5 pl-3.5 pr-3 text-sm tabular-nums text-foreground outline-none transition-colors hover:border-foreground/20 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 disabled:hover:border-foreground/10"
      >
        {/*
          Every label, hidden, in one cell with the shown one, so the widest as
          rendered holds the width (FS-KK5FT R67). Not the longest string: in
          Lora 12pm draws wider than 12am.
        */}
        <span className="grid text-left">
          {options.map((o) => (
            <span key={o.value} aria-hidden className="invisible col-start-1 row-start-1">
              {o.label}
            </span>
          ))}
          <span id={valueId} className="col-start-1 row-start-1">
            {options[selectedIndex]?.label ?? String(value)}
          </span>
        </span>
        <ChevronDown
          aria-hidden
          strokeWidth={1.75}
          className={cn(
            'h-4 w-4 shrink-0 text-foreground/50 transition-transform duration-200 motion-reduce:transition-none',
            open && 'rotate-180'
          )}
        />
      </button>
      {open && (
        <ul
          ref={listRef}
          role="listbox"
          tabIndex={-1}
          aria-labelledby={labelledBy}
          aria-activedescendant={optionId(active)}
          onKeyDown={onListKey}
          onBlur={onListBlur}
          onMouseDown={(e) => e.preventDefault()}
          className={cn(
            // Below the trigger, from its left edge, over the rest of the
            // block; about six rows, then it scrolls.
            'absolute left-0 top-full z-20 mt-1 max-h-[14.5rem] min-w-full overflow-y-auto rounded-xl bg-card/95 p-1.5 outline-none backdrop-blur-md',
            'ring-1 ring-foreground/10 shadow-[0_18px_40px_-24px_rgba(0,0,0,0.85)]',
            'animate-in fade-in-0 duration-150 motion-reduce:animate-none'
          )}
        >
          {options.map((o, i) => {
            const selected = i === selectedIndex;
            return (
              <li
                key={o.value}
                id={optionId(i)}
                role="option"
                aria-selected={selected}
                onClick={() => choose(i)}
                onMouseMove={() => i !== active && setActive(i)}
                className={cn(
                  'flex cursor-pointer items-center justify-between gap-3 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-sm tabular-nums transition-colors duration-150 motion-reduce:transition-none',
                  i === active && 'bg-foreground/[0.06]',
                  selected ? 'text-primary' : 'text-foreground/75'
                )}
              >
                {o.label}
                <Check
                  aria-hidden
                  strokeWidth={2}
                  className={cn('h-4 w-4 shrink-0', !selected && 'invisible')}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
