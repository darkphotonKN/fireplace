/**
 * The `--drawing-*` look tokens as a real browser's computed style reports them, read from
 * `getComputedStyle(document.documentElement)` on the dev server. Not the source text of
 * `globals.css`: the CSS pipeline lowercases hex and rewrites `#rrggbbaa` as `rgba(r, g, b, .a)`.
 */
export const BROWSER_LIGHT_TOKENS: Readonly<Record<string, string>> = {
  '--drawing-paper': '#f5eee1',
  '--drawing-grid': 'rgba(224, 122, 95, .28)',
  '--drawing-glow': 'rgba(236, 155, 95, .08)',
  '--drawing-accent': '#d4573b',
  '--drawing-halo': 'none',
  '--drawing-ink-painted': '#2b211c',
}

export const BROWSER_DARK_TOKENS: Readonly<Record<string, string>> = {
  '--drawing-paper': '#26201b',
  '--drawing-grid': 'rgba(236, 155, 95, .22)',
  '--drawing-glow': 'rgba(224, 122, 95, .1)',
  '--drawing-accent': '#f76f53',
  '--drawing-halo': '#eadfcf',
  '--drawing-ink-painted': '#eadfcf',
}

/** A computed style that answers these tokens, as the browser would. */
export function styleOf(tokens: Readonly<Record<string, string>>): Pick<CSSStyleDeclaration, 'getPropertyValue'> {
  return { getPropertyValue: (name: string) => tokens[name] ?? '' }
}
