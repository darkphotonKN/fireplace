import { describe, it, expect } from 'vitest';
import { initials } from './initials';

/** The account avatar's letters (FS-3YT0H R30, §Edge States). */
describe('initials', () => {
  it.each([
    ['two words', 'Alex Moreno', 'AM'],
    ['three words: first and last', 'Mary Ann Lee', 'ML'],
    ['one word', 'Cher', 'C'],
    ['lower case, extra spaces', '  bart   simpson ', 'BS'],
    ['the "User" fallback', 'User', 'U'],
    ['empty', '', ''],
    ['blank', '   ', ''],
    ['loading (no name yet)', null, ''],
  ])('%s', (_case, name, expected) => {
    expect(initials(name)).toBe(expected);
  });
});
