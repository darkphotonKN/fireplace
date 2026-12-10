/**
 * The account avatar's letters (FS-3YT0H R30): the first letters of the first
 * and last words of the name, upper case. One word gives one letter; no name
 * yet (loading) or a blank one gives none, and the avatar shows an empty circle.
 */
export function initials(name: string | null): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const first = (word: string) => Array.from(word)[0].toUpperCase();
  return words.length === 1 ? first(words[0]) : first(words[0]) + first(words[words.length - 1]);
}
