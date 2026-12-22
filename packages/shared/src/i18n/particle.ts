/**
 * The Korean particle a word's last syllable asks for: `closed` after a final consonant, `open` after a vowel. A word that
 * does not end in Hangul gets both forms, 이(가): how a name like Kael is read is not ours to say.
 */
export function particle(word: string, closed: string, open: string): string {
  const syllable = word.charCodeAt(word.length - 1) - 0xac00;
  if (!(syllable >= 0 && syllable < 11172)) return `${closed}(${open})`;
  return syllable % 28 ? closed : open;
}

/** 그린 웜과, 프렌지 보어와 */
export const withParticle = (word: string, closed: string, open: string): string => word + particle(word, closed, open);

/** Who does it: 바렌이, 세라가, and 내가 for the player's own figure. */
export const subject = (name: string): string => (name === '나' ? '내가' : withParticle(name, '이', '가'));
