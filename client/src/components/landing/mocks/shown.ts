/**
 * Test helper for the tile mocks: what `el` shows in one phase of its reveal.
 * At start the parts that only arrive on reveal are not there yet; at the end
 * the parts that leave are gone. Text nodes are joined by single spaces.
 */
export function shown(el: Element, phase: 'start' | 'end'): string {
  const copy = el.cloneNode(true) as Element;
  const hidden = phase === 'start' ? 'enter' : 'leave';
  copy.querySelectorAll(`[data-reveal-part="${hidden}"]`).forEach((part) => part.remove());
  const texts: string[] = [];
  const walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) texts.push(walker.currentNode.textContent ?? '');
  return texts.join(' ').replace(/\s+/g, ' ').trim();
}
