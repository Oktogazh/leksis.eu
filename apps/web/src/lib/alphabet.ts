// Letters typed with the wrong keyboard: Latin ones in a Ukrainian word, Cyrillic ones in a Breton one.

/** Scripts that are written together count as one alphabet, so the notice never says which one a gap hides. */
const ALPHABETS = [
  ["Han", "Hiragana", "Katakana", "Bopomofo", "Hangul"],
  ...[
    "Latin", "Cyrillic", "Greek", "Arabic", "Hebrew", "Armenian", "Georgian", "Thai", "Lao", "Tifinagh", "Nko", "Thaana", "Syriac",
    "Devanagari", "Bengali", "Gurmukhi", "Gujarati", "Oriya", "Tamil", "Telugu", "Kannada", "Malayalam", "Sinhala", "Tibetan", "Myanmar",
    "Khmer", "Ethiopic", "Mongolian", "Cherokee", "Canadian_Aboriginal", "Ol_Chiki", "Meetei_Mayek", "Javanese", "Balinese", "Adlam", "Vai", "Yi",
  ].map((s) => [s]),
].map((scripts) => ({ name: scripts[0]!, letter: new RegExp(`[${scripts.map((s) => `\\p{Script=${s}}`).join("")}]`, "u") }));

/** Alphabets with a key for each letter. The others are often typed in Latin letters first (Japanese, Hindi). */
const ONE_KEY_A_LETTER = new Set(["Latin", "Cyrillic", "Greek", "Arabic", "Hebrew", "Armenian", "Georgian"]);

const alphabetsOf = (text: string) => ALPHABETS.filter((a) => a.letter.test(text));

/**
 * The letters of `typed` that belong to another alphabet than the hidden ones. Accents, signs and
 * alphabets not listed are never reported. `composing`: the text is not final yet. Android composes
 * every word, so Latin letters in a Cyrillic word are reported at once, but not the "ka" that
 * becomes "か".
 */
export function foreignLetters(typed: string, hidden: string, composing = false): string[] {
  const expected = alphabetsOf(hidden);
  if (!expected.length || (composing && !expected.every((a) => ONE_KEY_A_LETTER.has(a.name)))) return [];
  return [...typed].filter((c) => {
    const own = alphabetsOf(c);
    return own.length > 0 && !own.some((a) => expected.includes(a));
  });
}
