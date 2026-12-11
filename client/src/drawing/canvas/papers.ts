import type { FireLook } from './fireLook'

/** The theme a paper belongs to: the toggle's `.dark` class on `<html>`, or none. */
export type Theme = 'light' | 'dark'

/** One paper the user can paint on: a stable lowercase id, its name, and its opaque `#rrggbb`. */
export interface Paper {
  id: string
  name: string
  value: string
}

/** The default paper of each theme: the theme look's own paper and glow. */
export const WARM = 'warm'

/**
 * The flat papers each theme offers after Warm, in order (FS-KP5R3 R155, tunable). Fixed values
 * rather than tokens: a menu, not a theme. Each keeps the theme's accent at 3:1 or more (R156); a
 * test holds it. The ids are what a remembered choice stores, so a retuned value keeps the choice.
 */
const FLAT_PAPERS: Readonly<Record<Theme, readonly Paper[]>> = {
  light: [
    { id: 'white', name: 'White', value: '#ffffff' },
    { id: 'snow', name: 'Snow', value: '#f7f8fa' },
    { id: 'ivory', name: 'Ivory', value: '#f7f3ea' },
    { id: 'mist', name: 'Mist', value: '#eeeff0' },
    { id: 'stone', name: 'Stone', value: '#e3e3e1' },
  ],
  dark: [
    { id: 'black', name: 'Black', value: '#000000' },
    { id: 'midnight', name: 'Midnight', value: '#121a2b' },
    { id: 'plum', name: 'Plum', value: '#1d1626' },
    { id: 'slate', name: 'Slate', value: '#22262c' },
    { id: 'umber', name: 'Umber', value: '#2b211a' },
  ],
}

/** The theme's six papers in order: Warm, painted as `look` (the theme's own look) paints its paper, then the flat ones. */
export function papersOf(theme: Theme, look: Pick<FireLook, 'paper'>): Paper[] {
  return [{ id: WARM, name: 'Warm', value: look.paper }, ...FLAT_PAPERS[theme]]
}

/** A remembered record read for `theme`: one of its papers' ids, else Warm (R160). */
export function paperOf(theme: Theme, record: string | null): string {
  return FLAT_PAPERS[theme].some((paper) => paper.id === record) ? (record as string) : WARM
}

/**
 * The look the editor paints in on `theme`'s paper `id` (R157, R158): `look` (that theme's own look)
 * itself on Warm, or on an id `theme` doesn't offer, another theme's included; else `look` with its
 * paper replaced and no glow. The grid, accent, halo and painted ink stay the theme's, so the halo
 * rule decides against the chosen paper.
 */
export function chosenLook(theme: Theme, look: FireLook, id: string): FireLook {
  const flat = FLAT_PAPERS[theme].find((paper) => paper.id === id)
  return flat ? { ...look, paper: flat.value, glow: null } : look
}
