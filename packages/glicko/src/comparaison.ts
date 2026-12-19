/**
 * Comparaison des réponses, reprise de la v9 (prototype hors ligne, « Comparaison des réponses »).
 *
 * Saisie et réponse passent par la même normalisation : NFC, invisibles retirés, espaces, apostrophes, ponctuation en bord
 * de mot, casse, accent tonique ukrainien, ґ = г, homoglyphes latins dans un mot cyrillique (et l'inverse pour fr/br/en).
 * On accepte le mot entier ou la suite après la lettre donnée (et la lettre donnée tapée deux fois).
 * Distance de Levenshtein 1 (en graphèmes, mot de 3 graphèmes ou plus) : « presque », seconde chance.
 */

const seg: Intl.Segmenter | null = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter() : null;

export const graphemes = (s: string): string[] => (seg ? [...seg.segment(s)].map((x) => x.segment) : [...s]);

const LAT_CYR: Record<string, string> = { a: "а", c: "с", e: "е", i: "і", o: "о", p: "р", x: "х", y: "у", k: "к", m: "м", t: "т", b: "в", h: "н", "ï": "ї" };
const CYR_LAT: Record<string, string> = { "а": "a", "с": "c", "е": "e", "і": "i", "о": "o", "р": "p", "х": "x", "у": "y", "к": "k" };
const CYRILLIQUE = new Set(["uk", "ru", "be", "bg", "sr", "mk"]);
const LATIN_HOMOGLYPHES = new Set(["fr", "br", "en"]);

export function norm(s: unknown, langue: string): string {
  let r = String(s == null ? "" : s).normalize("NFC");
  if (CYRILLIQUE.has(langue)) r = r.normalize("NFD").replace(/[\u0300\u0301]/g, "").normalize("NFC");
  r = r
    .replace(/\p{Cf}/gu, "")
    .replace(/[\p{Zs}\t\n\r]+/gu, " ")
    .replace(/[’ʼ`‘´′ʹʻ]/g, "'")
    .toLowerCase()
    .trim()
    .replace(/^[\s.,!?;:…«»"“”„()[\]\-–—]+|[\s.,!?;:…«»"“”„()[\]\-–—]+$/gu, "");
  if (CYRILLIQUE.has(langue)) r = [...r].map((ch) => LAT_CYR[ch] ?? ch).join("").replace(/ґ/g, "г");
  else if (LATIN_HOMOGLYPHES.has(langue)) r = [...r].map((ch) => CYR_LAT[ch] ?? ch).join("");
  return r;
}

export function levenshtein(a: string, b: string): number {
  const A = graphemes(a);
  const B = graphemes(b);
  const d = Array.from({ length: B.length + 1 }, (_, j) => j);
  for (let i = 1; i <= A.length; i++) {
    let p = d[0]!;
    d[0] = i;
    for (let j = 1; j <= B.length; j++) {
      const q = d[j]!;
      d[j] = Math.min(d[j]! + 1, d[j - 1]! + 1, p + (A[i - 1] === B[j - 1] ? 0 : 1));
      p = q;
    }
  }
  return d[B.length]!;
}

export interface Comparaison {
  juste: boolean;
  presque: boolean;
  distance: number;
}

/**
 * @param modeLettres vrai pour les exercices « lettres » et « mot-seul » : on tape seulement ce qui manque,
 *                    aucune lettre n'est donnée et il n'y a pas de « presque ».
 */
export function comparer(saisie: string, reponses: string[], langue: string, modeLettres = false): Comparaison {
  const s = norm(saisie, langue);
  if (!s) return { juste: false, presque: false, distance: Infinity };
  let best = Infinity;
  for (const rep of reponses) {
    const n = norm(rep, langue);
    const h = graphemes(n)[0] ?? "";
    const cands = modeLettres ? [s] : [s, h + s];
    if (!modeLettres && s.startsWith(h + h) && !n.startsWith(h + h)) cands.push(s.slice(h.length));
    for (const c of cands) {
      const d = c === n ? 0 : levenshtein(c, n);
      if (d < best) best = d;
      if (best === 0) return { juste: true, presque: false, distance: 0 };
    }
    if (best === 1 && (modeLettres || graphemes(n).length < 3)) best = 2;
  }
  return { juste: false, presque: best === 1, distance: best };
}
