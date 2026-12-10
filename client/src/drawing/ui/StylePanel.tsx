import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { MIXED, type ShownStyle } from '../model/restyle'
import { STYLE_PALETTE, sameColour, type Style } from '../model/style'

export interface StylePanelProps {
  /**
   * The values to show as active: the Current style with nothing selected, else the Selection's.
   * A `MIXED` value marks no choice; an absent property hides its group.
   */
  style: Readonly<ShownStyle>
  /** Reports the one property a click picked. */
  onPick: (style: Partial<Style>) => void
  /**
   * The font-size group's caption: "Label size" when the Selection is only rectangles, ellipses and
   * lines, whose size is their Label's; "Text size" otherwise, the default.
   */
  sizeCaption?: 'Label size' | 'Text size'
}

interface Choice {
  key: string
  label: string
  /** A tooltip, when the shown content is only an abbreviation or a colour. */
  title?: string
  active: boolean
  pick: Partial<Style>
  content: ReactNode
}

/** The words S, M and L stand for, as tooltips. */
const SIZE_WORDS: Readonly<Record<string, string>> = { S: 'Small', M: 'Medium', L: 'Large' }

/** What each palette colour is called, so a swatch is named by a word rather than its hex. */
const COLOUR_NAMES: Readonly<Record<string, string>> = {
  '#2b211c': 'ink',
  '#e07a5f': 'coral',
  '#f2a98a': 'peach',
  '#b9583f': 'rust',
  '#ec9b5f': 'amber',
}

const colourName = (colour: string | null) => (colour === null ? 'none' : (COLOUR_NAMES[colour.toLowerCase()] ?? colour))

interface GroupProps {
  label: string
  /** The short caption shown over the group; the group's accessible name stays `label`. */
  caption: string
  /** Colour swatches in a row of chips, or sizes as one segmented control. Looks only. */
  kind: 'swatches' | 'segmented'
  choices: Choice[]
  onPick: StylePanelProps['onPick']
}

const FOCUS = 'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'

const BUTTONS: Record<GroupProps['kind'], string> = {
  swatches: cn(
    'inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-muted',
    'aria-pressed:ring-2 aria-pressed:ring-ring aria-pressed:ring-offset-1 aria-pressed:ring-offset-card',
    FOCUS,
  ),
  segmented: cn(
    'inline-flex h-7 min-w-8 items-center justify-center rounded px-1.5 text-xs text-muted-foreground transition-colors',
    'hover:text-foreground aria-pressed:bg-muted aria-pressed:text-foreground',
    FOCUS,
  ),
}

function Group({ label, caption, kind, choices, onPick }: GroupProps) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground" aria-hidden="true">
        {caption}
      </span>
      <div
        className={cn('flex items-center', kind === 'swatches' ? 'gap-1' : 'gap-0.5 rounded-md border border-border p-0.5')}
        role="group"
        aria-label={label}
      >
        {choices.map((c) => (
          <button
            key={c.key}
            type="button"
            aria-label={c.label}
            title={c.title}
            aria-pressed={c.active}
            className={BUTTONS[kind]}
            onClick={() => onPick(c.pick)}
          >
            {c.content}
          </button>
        ))}
      </div>
    </div>
  )
}

/** A swatch painted its stored `colour`, as the canvas paints it; `null` is the "no fill" mark. */
const swatch = (colour: string | null) =>
  colour === null ? (
    <span className="swatch relative h-5 w-5 overflow-hidden rounded-full border border-foreground/30" aria-hidden="true">
      <span className="absolute -top-0.5 left-1/2 h-6 w-px rotate-45 bg-muted-foreground" />
    </span>
  ) : (
    <span className="swatch h-5 w-5 rounded-full border border-foreground/15" aria-hidden="true" style={{ background: colour }} />
  )

/**
 * The style panel beside the toolbar: stroke, fill, stroke-width and font-size groups from
 * STYLE_PALETTE, each shown only when `style` has its property, each button named and marked with
 * `aria-pressed` like the toolbar. Click only. A value matching no choice leaves its group with none
 * active. No arrowhead toggles. One group per row, so it stays narrow on a 375px screen.
 */
export function StylePanel({ style, onPick, sizeCaption = 'Text size' }: StylePanelProps) {
  const { stroke, fill, strokeWidth, fontSize } = style
  const strokes: Choice[] = STYLE_PALETTE.strokes.map((colour) => ({
    key: colour,
    label: `Stroke ${colourName(colour)}`,
    title: colourName(colour),
    active: stroke !== MIXED && stroke !== undefined && sameColour(stroke, colour),
    pick: { stroke: colour },
    content: swatch(colour),
  }))
  const fills: Choice[] = STYLE_PALETTE.fills.map((colour) => ({
    key: colour ?? 'none',
    label: `Fill ${colourName(colour)}`,
    title: colour === null ? 'No fill' : colourName(colour),
    active: fill !== MIXED && fill !== undefined && sameColour(fill, colour),
    pick: { fill: colour },
    content: swatch(colour),
  }))
  const widths: Choice[] = STYLE_PALETTE.widths.map(({ name, value }) => ({
    key: name,
    label: `Stroke width ${name}`,
    title: name,
    active: strokeWidth === value,
    pick: { strokeWidth: value },
    content: <span className="w-4 rounded-full bg-current" aria-hidden="true" style={{ height: value }} />,
  }))
  const fontSizes: Choice[] = STYLE_PALETTE.fontSizes.map(({ name, value }) => ({
    key: name,
    label: `Font size ${name}`,
    title: SIZE_WORDS[name],
    active: fontSize === value,
    pick: { fontSize: value },
    content: <span aria-hidden="true">{name}</span>,
  }))
  return (
    <div
      className="flex flex-col items-start gap-2 rounded-tile border border-border bg-card/95 p-2 shadow-tile backdrop-blur-sm"
      role="toolbar"
      aria-label="Style"
    >
      {'stroke' in style && <Group label="Stroke" caption="Stroke" kind="swatches" choices={strokes} onPick={onPick} />}
      {'fill' in style && <Group label="Fill" caption="Fill" kind="swatches" choices={fills} onPick={onPick} />}
      {'strokeWidth' in style && (
        <Group label="Stroke width" caption="Width" kind="segmented" choices={widths} onPick={onPick} />
      )}
      {'fontSize' in style && (
        <Group label="Font size" caption={sizeCaption} kind="segmented" choices={fontSizes} onPick={onPick} />
      )}
    </div>
  )
}
