// What differs between two versions of a sentence, word by word.

export interface Piece {
  text: string;
  /** Not in the other version. */
  own: boolean;
}

function words(text: string, language: string): string[] {
  try {
    return [...new Intl.Segmenter(language, { granularity: "word" }).segment(text)].map((s) => s.segment);
  } catch {
    return text.split(/(\s+)/).filter(Boolean);
  }
}

/** Both versions cut in pieces, those the other does not have being marked. */
export function difference(a: string, b: string, language: string): [Piece[], Piece[]] {
  const [x, y] = [words(a, language), words(b, language)];
  const same: Uint16Array[] = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1));
  for (let i = x.length - 1; i >= 0; i--)
    for (let j = y.length - 1; j >= 0; j--) same[i]![j] = x[i] === y[j] ? same[i + 1]![j + 1]! + 1 : Math.max(same[i + 1]![j]!, same[i]![j + 1]!);
  const out: [Piece[], Piece[]] = [[], []];
  const add = (side: 0 | 1, text: string, own: boolean) => {
    const last = out[side].at(-1);
    if (last?.own === own) last.text += text;
    else out[side].push({ text, own });
  };
  let [i, j] = [0, 0];
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) {
      add(0, x[i++]!, false);
      add(1, y[j++]!, false);
    } else if (j >= y.length || (i < x.length && same[i + 1]![j]! >= same[i]![j + 1]!)) add(0, x[i++]!, true);
    else add(1, y[j++]!, true);
  }
  // A space between two words that differ belongs to the difference.
  return out.map((side) =>
    side.reduce<Piece[]>((joined, p, k) => {
      const own = p.own || (p.text.trim() === "" && k > 0 && k < side.length - 1);
      const last = joined.at(-1);
      if (last?.own === own) last.text += p.text;
      else joined.push({ text: p.text, own });
      return joined;
    }, []),
  ) as [Piece[], Piece[]];
}
