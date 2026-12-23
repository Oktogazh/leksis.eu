// What a language's spelling says that no text shows, for the words and letters of the exercises
// (segmentation.ts). Data only: a language absent from it follows the general rule, and adding one
// changes no code. To move to the language records once they can hold it.

export interface Spelling {
  /**
   * The words shortened before an apostrophe, in lowercase: French "l'eau" is two words. Any other
   * apostrophe between two letters is part of its word: "c'hoant", "п'ять", "aujourd'hui", "don't".
   */
  elided?: readonly string[];
  /** The letters of the alphabet written with several characters, in lowercase, with a straight apostrophe. */
  letters?: readonly string[];
}

const words = (list: string): readonly string[] => list.split(" ");
const kinyarwanda = words("b bw by c cy k kw mw n nk rw ry tw vy w y z");

/** By language tag, or its first part. Beyond br, fr and it, read off the FLORES sentences: to be checked by speakers. */
export const SPELLINGS: Readonly<Record<string, Spelling>> = {
  ast: { elided: words("d l m n p qu s t") },
  br: { elided: words("d m n z"), letters: ["ch", "c'h"] },
  ca: { elided: words("d l m n s t") },
  fr: { elided: words("c ç d j jusqu l lorsqu m n puisqu qu quoiqu s t") },
  fur: { elided: words("l") },
  ga: { elided: words("b d") },
  gd: { elided: words("d dh") },
  ig: { elided: words("n") },
  it: { elided: words("all anch bell c coll com cos d dall dell dov gl l m mezz n nell nient quand quell quest s sant senz sott sull t tutt un v") },
  lb: { elided: words("d") },
  lg: { elided: words("b bw by g gw gy kw ky lw ly n w y z") },
  lij: { elided: words("ch comm d dond gh int l m n quand quell quest s st t tutt unn v") },
  lmo: { elided: words("d g gh l m n s t un ün") },
  mt: { elided: words("b f m t x") },
  oc: { elided: words("c d j l m n qu s t") },
  rn: { elided: kinyarwanda },
  rw: { elided: kinyarwanda },
  sc: { elided: words("b cust l m nch nd s t un") },
  scn: { elided: words("all c cc com d l n nn p s st t un unn") },
  vec: { elided: words("d l n ntel un") },
};

export const spellingOf = (language: string): Spelling =>
  SPELLINGS[language.toLowerCase()] ?? SPELLINGS[language.toLowerCase().split("-")[0]!] ?? {};
