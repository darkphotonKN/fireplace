import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * The product's lucide glyphs, drawn inline for the mocks (FS-XCTMG R13, R37):
 * a mock never imports `lucide-react` through a product component, and an
 * inline `svg` carries no role, so the mock contract holds. Paths are lucide's
 * own, at its 24-unit grid and the product's 1.75 stroke. Size and colour come
 * from `className`. Static: no glyph here ever animates.
 */
function Glyph({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn('shrink-0', className)}
    >
      {children}
    </svg>
  );
}

/** lucide's ChevronRight, turned open (90°), as an unfolded card or ribbon shows it. */
export function ChevronOpen({ className }: { className?: string }) {
  return (
    <Glyph className={cn('rotate-90', className)}>
      <path d="m9 18 6-6-6-6" />
    </Glyph>
  );
}

/** lucide's GripVertical: the card's drag handle. */
export function Grip({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <circle cx="9" cy="12" r="1" />
      <circle cx="9" cy="5" r="1" />
      <circle cx="9" cy="19" r="1" />
      <circle cx="15" cy="12" r="1" />
      <circle cx="15" cy="5" r="1" />
      <circle cx="15" cy="19" r="1" />
    </Glyph>
  );
}

/** lucide's MoreHorizontal: the card's item menu. */
export function More({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
      <circle cx="5" cy="12" r="1" />
    </Glyph>
  );
}

/** lucide's Search: the items search field's glass. */
export function Glass({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </Glyph>
  );
}

/** lucide's List: the view toggle's checklist reading. */
export function ListGlyph({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M3 6h.01M3 12h.01M3 18h.01M8 6h13M8 12h13M8 18h13" />
    </Glyph>
  );
}

/** lucide's LayoutGrid: the view toggle's milestone reading. */
export function GridGlyph({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <rect width="7" height="7" x="3" y="3" rx="1" />
      <rect width="7" height="7" x="14" y="3" rx="1" />
      <rect width="7" height="7" x="14" y="14" rx="1" />
      <rect width="7" height="7" x="3" y="14" rx="1" />
    </Glyph>
  );
}

/** lucide's Settings: the items toolbar's cog. */
export function Cog({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </Glyph>
  );
}

/** lucide's Paperclip: a drawing clipped in from the board. */
export function Paperclip({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M13.234 20.252 21 12.3" />
      <path d="m16 6-8.414 8.586a2 2 0 0 0 0 2.828 2 2 0 0 0 2.828 0l8.414-8.586a4 4 0 0 0 0-5.656 4 4 0 0 0-5.656 0l-8.415 8.585a6 6 0 1 0 8.486 8.486" />
    </Glyph>
  );
}

/** lucide's PenLine: a drawing's mark beside its title. */
export function PenLine({ className }: { className?: string }) {
  return (
    <Glyph className={className}>
      <path d="M12 20h9" />
      <path d="M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z" />
    </Glyph>
  );
}

/**
 * The board toolbar's glyphs (drawing/ui/Toolbar.tsx), in its order: the seven
 * tools, then undo and redo. Keyed by what each does.
 */
export const BOARD_GLYPHS = {
  select: <path d="M4.037 4.688a.495.495 0 0 1 .651-.651l16 6.5a.5.5 0 0 1-.063.947l-6.124 1.58a2 2 0 0 0-1.438 1.435l-1.579 6.126a.5.5 0 0 1-.947.063z" />,
  rectangle: <rect width="18" height="18" x="3" y="3" rx="2" />,
  ellipse: <circle cx="12" cy="12" r="10" />,
  line: <path d="M5 12h14" />,
  arrow: (
    <>
      <path d="M18 8L22 12L18 16" />
      <path d="M2 12H22" />
    </>
  ),
  text: (
    <>
      <polyline points="4 7 4 4 20 4 20 7" />
      <line x1="9" x2="15" y1="20" y2="20" />
      <line x1="12" x2="12" y1="4" y2="20" />
    </>
  ),
  pen: (
    <>
      <path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" />
      <path d="m15 5 4 4" />
    </>
  ),
  undo: (
    <>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11" />
    </>
  ),
  redo: (
    <>
      <path d="m15 14 5-5-5-5" />
      <path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5A5.5 5.5 0 0 0 9.5 20H13" />
    </>
  ),
} as const;

export type BoardGlyphName = keyof typeof BOARD_GLYPHS;

/** One of the board toolbar's glyphs, by name. */
export function BoardGlyph({ name, className }: { name: BoardGlyphName; className?: string }) {
  return <Glyph className={className}>{BOARD_GLYPHS[name]}</Glyph>;
}

/** The check inside a ticked box, on its own 12-unit grid. */
export function Check({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 12 12" className={cn('h-3 w-3 text-primary-foreground', className)}>
      <path
        d="M2.5 6.2 4.8 8.5 9.5 3.8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
