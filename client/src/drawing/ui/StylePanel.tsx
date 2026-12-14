import type { ReactNode } from 'react'
import { Minus, MoveHorizontal, MoveRight, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { FALLBACK_LOOK } from '../canvas/fireLook'
import { cssFontFamily } from '../canvas/fonts'
import { paintedColour, type Backdrop } from '../canvas/ink'
import type { Corners } from '../model/corners'
import { MIXED, type ShownStyle } from '../model/restyle'
import { STYLE_PALETTE, sameColour, type Arrowheads, type Style } from '../model/style'
import { FONTS, TEXT_SIZES, type Font } from '../model/text'

export interface StylePanelProps {
  /**
   * The values to show as active: the Current style with nothing selected, else the Selection's.
   * A `MIXED` value marks no choice; an absent property hides its group.
   */
  style: Readonly<ShownStyle>
  /** Reports the one property a click picked. */
  onPick: (style: Partial<Style>) => void
  /**
   * The font-size group's caption: "Label size" when every selected shape with a size is a
   * rectangle, ellipse or line, whose size is its Label's; "Text size" otherwise, the default.
   */
  sizeCaption?: 'Label size' | 'Text size'
  /**
   * The Arrowheads group's value (R92): a choice, or `MIXED` for none active. Absent hides the
   * group, as when the Selection holds no line.
   */
  arrowheads?: Arrowheads | typeof MIXED
  /** Reports the arrowheads a click picked. */
  onPickArrowheads?: (arrowheads: Arrowheads) => void
  /**
   * The Corners group's value (R132): a choice, or `MIXED` for none active. Absent hides the
   * group, as when the Selection holds no rectangle.
   */
  corners?: Corners | typeof MIXED
  /** Reports the corners a click picked. */
  onPickCorners?: (corners: Corners) => void
  /**
   * The shown theme's paper, so each swatch shows the colour it paints there (FS-KP5R3 R142): the
   * ink's in the paper's painted ink. Absent is the light paper, where every swatch is as stored.
   */
  backdrop?: Backdrop
}

interface Choice<P = Partial<Style>> {
  key: string
  label: string
  /** A tooltip, when the shown content is only an abbreviation or a colour. */
  title?: string
  active: boolean
  pick: P
  content: ReactNode
}

/** What each face is called on its button (FS-KP5R3 R103). */
const FONT_NAMES: Readonly<Record<Font, string>> = { fireplace: 'Fireplace', plain: 'Plain', hand: 'Hand', code: 'Code' }

/** The Font group's choices: each face's name, set in that face, so the choice shows itself. */
const fontChoices = (shown: ShownStyle['font']): Choice[] =>
  FONTS.map((font) => ({
    key: font,
    label: `Font ${FONT_NAMES[font]}`,
    active: shown === font,
    pick: { font },
    content: (
      <span aria-hidden="true" style={{ fontFamily: cssFontFamily(font) }}>
        {FONT_NAMES[font]}
      </span>
    ),
  }))

/** The words S, M, L and XL stand for, as tooltips; a size with no word is a compile error. */
const SIZE_WORDS: Readonly<Record<keyof typeof TEXT_SIZES, string>> = { S: 'Small', M: 'Medium', L: 'Large', XL: 'Extra large' }

/** What each palette colour is called, so a swatch is named by a word rather than its hex. */
const COLOUR_NAMES: Readonly<Record<string, string>> = {
  '#2b211c': 'ink',
  '#e07a5f': 'coral',
  '#f2a98a': 'peach',
  '#b9583f': 'rust',
  '#ec9b5f': 'amber',
}

const colourName = (colour: string | null) => (colour === null ? 'none' : (COLOUR_NAMES[colour.toLowerCase()] ?? colour))

interface GroupProps<P = Partial<Style>> {
  label: string
  /** The short caption shown over the group; the group's accessible name stays `label`. */
  caption: string
  /** Colour swatches in a row of chips, or sizes as one segmented control. Looks only. */
  kind: 'swatches' | 'segmented'
  choices: Choice<P>[]
  onPick: (pick: P) => void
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

function Group<P>({ label, caption, kind, choices, onPick }: GroupProps<P>) {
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

/** A swatch painted `colour` as the canvas paints it on `backdrop`; `null` is the "no fill" mark. */
const swatch = (colour: string | null, backdrop: Backdrop) =>
  colour === null ? (
    <span className="swatch relative h-5 w-5 overflow-hidden rounded-full border border-foreground/30" aria-hidden="true">
      <span className="absolute -top-0.5 left-1/2 h-6 w-px rotate-45 bg-muted-foreground" />
    </span>
  ) : (
    <span className="swatch h-5 w-5 rounded-full border border-foreground/15" aria-hidden="true" style={{ background: paintedColour(colour, backdrop) }} />
  )

/** The Arrowheads choices in order (R91): the name each button ends with, its tooltip and icon. */
const ARROWHEAD_CHOICES: readonly { value: Arrowheads; name: string; title: string; Icon: LucideIcon }[] = [
  { value: 'none', name: 'none', title: 'None', Icon: Minus },
  { value: 'one', name: 'one end', title: 'One end', Icon: MoveRight },
  { value: 'both', name: 'both', title: 'Both', Icon: MoveHorizontal },
]

/** The Arrowheads group: shown only when it has a value, `MIXED` marking no choice. */
function ArrowheadsGroup({ value, onPick }: { value: Arrowheads | typeof MIXED; onPick: (arrowheads: Arrowheads) => void }) {
  const choices: Choice<Arrowheads>[] = ARROWHEAD_CHOICES.map(({ value: choice, name, title, Icon }) => ({
    key: choice,
    label: `Arrowheads ${name}`,
    title,
    active: value === choice,
    pick: choice,
    content: <Icon className="h-4 w-4" aria-hidden="true" />,
  }))
  return <Group label="Arrowheads" caption="Arrowheads" kind="segmented" choices={choices} onPick={onPick} />
}

/** The Corners choices in order (R131): the name each button ends with, its tooltip and its mark's corner radius in px. */
const CORNER_CHOICES: readonly { value: Corners; name: string; title: string; radius: number }[] = [
  { value: 'sharp', name: 'sharp', title: 'Sharp', radius: 0 },
  { value: 'round', name: 'round', title: 'Round', radius: 3 },
  { value: 'rounder', name: 'rounder', title: 'Rounder', radius: 6 },
]

/** The Corners group: shown only when it has a value, `MIXED` marking no choice. Each mark is a small CSS square outline. */
function CornersGroup({ value, onPick }: { value: Corners | typeof MIXED; onPick: (corners: Corners) => void }) {
  const choices: Choice<Corners>[] = CORNER_CHOICES.map(({ value: choice, name, title, radius }) => ({
    key: choice,
    label: `Corners ${name}`,
    title,
    active: value === choice,
    pick: choice,
    content: <span className="h-3.5 w-3.5 border-[1.5px] border-current" aria-hidden="true" style={{ borderRadius: radius }} />,
  }))
  return <Group label="Corners" caption="Corners" kind="segmented" choices={choices} onPick={onPick} />
}

/**
 * The style panel beside the toolbar: stroke, fill, stroke-width and font-size groups from
 * STYLE_PALETTE and the Font group from FONTS, each shown only when `style` has its property, each button named and marked with
 * `aria-pressed` like the toolbar. Click only. A value matching no choice leaves its group with none
 * active. The Arrowheads group, after Width, shows when `arrowheads` is given, and the Corners group, after it, when
 * `corners` is. One group per row, so it stays narrow on a 375px screen.
 */
export function StylePanel({
  style,
  onPick,
  sizeCaption = 'Text size',
  arrowheads,
  onPickArrowheads,
  corners,
  onPickCorners,
  backdrop = FALLBACK_LOOK,
}: StylePanelProps) {
  const { stroke, fill, strokeWidth, fontSize } = style
  const strokes: Choice[] = STYLE_PALETTE.strokes.map((colour) => ({
    key: colour,
    label: `Stroke ${colourName(colour)}`,
    title: colourName(colour),
    active: stroke !== MIXED && stroke !== undefined && sameColour(stroke, colour),
    pick: { stroke: colour },
    content: swatch(colour, backdrop),
  }))
  const fills: Choice[] = STYLE_PALETTE.fills.map((colour) => ({
    key: colour ?? 'none',
    label: `Fill ${colourName(colour)}`,
    title: colour === null ? 'No fill' : colourName(colour),
    active: fill !== MIXED && fill !== undefined && sameColour(fill, colour),
    pick: { fill: colour },
    content: swatch(colour, backdrop),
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
    // The palette's size names are TEXT_SIZES' keys (Object.entries types them as string).
    title: SIZE_WORDS[name as keyof typeof TEXT_SIZES],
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
      {arrowheads !== undefined && onPickArrowheads && <ArrowheadsGroup value={arrowheads} onPick={onPickArrowheads} />}
      {corners !== undefined && onPickCorners && <CornersGroup value={corners} onPick={onPickCorners} />}
      {'fontSize' in style && (
        <Group label="Font size" caption={sizeCaption} kind="segmented" choices={fontSizes} onPick={onPick} />
      )}
      {'font' in style && <Group label="Font" caption="Font" kind="segmented" choices={fontChoices(style.font)} onPick={onPick} />}
    </div>
  )
}
