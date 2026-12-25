// The equations of the docs: each one can be drawn, French and English say the same, and computing with them
// gives what the code gives. What is computed is the published LaTeX itself (`latex.ts`), with its settings filled.
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import katex from "katex";
import { GLICKO2, newLearnerRating, newMaskRating, playRound2, rdAfterAbsence2, type Rating2 } from "@leksis/glicko";
import { gapStart, inRange, learnerTarget, LEARNING_SETTINGS, longerWords, targetSuccess, type LearnerDoc, type ProgressLanguage } from "@leksis/types";
import { takeUp } from "../../api/src/learning/progress";
import { renderDoc } from "../src/docs/render";
import { fillSettings, hasEquations } from "../src/docs/settings";
import { Equations, type Values } from "./latex";

const docs = new URL("../src/docs/", import.meta.url);
const slugs = readdirSync(docs).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3));
const page = (slug: string, language: string) => fillSettings(readFileSync(new URL(`${language === "en" ? "" : `${language}/`}${slug}.md`, docs), "utf-8"), language);
const LANGUAGES = ["en", "fr"];

/** The LaTeX of a page, as it reaches KaTeX: the blocks, and what is within a line. */
function latex(markdown: string): { blocks: string[]; inline: string[] } {
  const found = { blocks: [] as string[], inline: [] as string[] };
  renderDoc(markdown, undefined, (tex, display) => (found[display ? "blocks" : "inline"].push(tex), ""));
  return found;
}

const near = (a: number, b: number, within: number, what: string) => assert.ok(Math.abs(a - b) <= within, `${what}: the page gives ${a}, the code ${b}`);

// ---- drawing -----------------------------------------------------------------------------------

for (const language of LANGUAGES) for (const slug of slugs) {
  test(`${language}/${slug}: every equation is one KaTeX can draw`, () => {
    const markdown = page(slug, language);
    const { blocks, inline } = latex(markdown);
    assert.equal(hasEquations(markdown), blocks.length + inline.length > 0);
    for (const tex of [...blocks, ...inline]) {
      assert.doesNotMatch(tex, /unknown setting/);
      assert.doesNotThrow(() => katex.renderToString(tex, { throwOnError: true, strict: "error" }), tex);
    }
    // None is left as plain text, nor a dollar that opens nothing.
    const rest = markdown.replace(/^```math\n[\s\S]*?^```$/gm, "").replace(/\$[^$\n]+\$/g, "");
    assert.doesNotMatch(rest, /\$|[√≤≥²]|\\[a-z]/);
  });
}

test("a setting in an equation is filled, LaTeX's own double braces are left alone", () => {
  const { tau, scale } = GLICKO2;
  assert.equal(fillSettings("$\\frac{{a}}{{{GLICKO2.scale}}} + {{RD}}$"), `$\\frac{{a}}{{${scale}}} + {{RD}}$`);
  assert.equal(fillSettings("```math\n{{GLICKO2.tau}}^2\n```", "fr"), `\`\`\`math\n{${String(tau).replace(".", "{,}")}}^2\n\`\`\``);
  assert.equal(fillSettings("{{GLICKO2.tau}} `{{GLICKO2.tau}}`", "fr"), "0,5 `0,5`");
  assert.equal(fillSettings("```\n{{GLICKO2.tau}}\n```", "fr"), "```\n0.5\n```");
  assert.match(fillSettings("${{GLICKO2.nothing}}$"), /unknown setting: GLICKO2.nothing/);
});

test("without KaTeX, a page shows its equations as LaTeX", () => {
  assert.equal(renderDoc("$a<b$ and `$c$`").trim(), "<p><code>a&lt;b</code> and <code>$c$</code></p>");
  assert.match(renderDoc("```math\na < b\n```"), /<div class="equation"><pre><code>a &lt; b<\/code><\/pre><\/div>/);
});

// ---- the two languages -------------------------------------------------------------------------

const WORDS: Record<string, string> = {
  trou: "mask", "trou, après": "mask, after", lu: "seen", nouveau: "new", après: "after", "aujourd’hui": "today", fiche: "saved", ici: "here",
  repris: "taken up", "si ": "if ", sinon: "otherwise", départ: "start", cible: "target",
};
/** French LaTeX with the words, commas and separators of the English. */
const inEnglish = (tex: string): string =>
  tex.replace(/\\text\{([^}]*)\}/g, (all, w: string) => (Object.hasOwn(WORDS, w) ? `\\text{${WORDS[w]}}` : all))
    .replaceAll("\\operatorname{borne}", "\\operatorname{clamp}").replace(/(?:\\,)?;(?!\s*\\rceil)/g, (m, i: number, s: string) => (s[i - 1] === "\\" ? m : ",")).replaceAll("{,}", ".");
const compact = (tex: string) => tex.replace(/\s+/g, "");

for (const slug of slugs) {
  test(`${slug}: the French equations say what the English ones say`, () => {
    const [en, fr] = [latex(page(slug, "en")), latex(page(slug, "fr"))];
    assert.deepEqual(fr.blocks.map(inEnglish).map(compact), en.blocks.map(compact));
    // The order of the words of a sentence may change.
    assert.deepEqual([...new Set(fr.inline.map(inEnglish).map(compact))].sort(), [...new Set(en.inline.map(compact))].sort());
  });
}

// ---- the rating --------------------------------------------------------------------------------

const rating = new Equations(latex(page("rating", "en")).blocks);
const settings = new Equations(["gaps", "difficulty", "next-exercise"].flatMap((slug) => latex(page(slug, "en")).blocks));

/** The number the page calls x₀: where its own f is zero. */
const root = (values: Values): number => {
  let [low, high] = [-40, 5];
  for (let i = 0; i < 80; i++) {
    const middle = (low + high) / 2;
    if (values.call("f", middle) > 0) low = middle;
    else high = middle;
  }
  return low;
};

/** One round, computed with the page alone: the learner's side, then the mask's. */
function byThePage(learner: Rating2, mask: Rating2, score: number, recent: readonly number[] = []) {
  const last = [...recent, score];
  const own = rating.from({
    r: learner.r, RD: learner.rd, sigma: learner.vol, r_mask: mask.r, RD_mask: mask.rd, s: score, x_0: root,
    n: last.length - 1 - last.findLastIndex((x) => x !== 1),
    m: last.slice(-GLICKO2.runLength).filter((x) => x === 0).length,
  });
  const other = rating.from({ r: mask.r, RD: mask.rd, sigma: mask.vol, r_j: learner.r, RD_j: learner.rd, s: 1 - score, x_0: root });
  return { own, other };
}

function sameRound(learner: Rating2, mask: Rating2, score: number, recent: readonly number[]) {
  const code = playRound2(learner, mask, score, recent);
  const { own, other } = byThePage(learner, mask, score, recent);
  const what = JSON.stringify({ learner, mask, score, recent });
  near(own.get("E"), code.learner.expected, 1e-9, `E ${what}`);
  near(own.get("w"), code.learner.weight, 1e-9, `w ${what}`);
  near(own.get("r_after"), code.learner.after.r, 1e-3, `r ${what}`);
  near(own.get("RD_after"), code.learner.after.rd, 1e-3, `RD ${what}`);
  near(own.get("sigma_new"), code.learner.after.vol, 1e-6, `σ ${what}`);
  near(other.get("E"), code.mask.expected, 1e-9, `the mask's E ${what}`);
  near(other.get("r'"), code.mask.after.r, 1e-3, `the mask's r ${what}`);
  near(other.get("RD_mask,after"), code.mask.after.rd, 1e-3, `the mask's RD ${what}`);
  near(other.get("sigma'"), code.mask.after.vol, 1e-6, `the mask's σ ${what}`);
  // f(x₀) = 0, and what a round is worth.
  assert.equal(rating.others.length, 2);
  for (const { left, right } of rating.others) near(own.side(left), own.side(right), 1e-6, `an equation that must hold ${what}`);
}

/** Always the same numbers, from 0 to 1. */
let seed = 7;
const random = () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646;
const between = (a: number, b: number) => a + (b - a) * random();

test("a round computed with the equations of the page is the one the code plays", () => {
  for (let i = 0; i < 3000; i++) {
    const learner = { r: between(0, 2200), rd: between(GLICKO2.rdMinLearner, GLICKO2.rdMax), vol: between(0.03, 0.12) };
    const mask = { r: i % 2 ? learner.r - between(-150, 800) : between(-300, 1800), rd: i % 3 ? between(GLICKO2.rdMinMask, GLICKO2.rdMax) : GLICKO2.rdMax, vol: between(0.03, 0.12) };
    const recent = Array.from({ length: Math.floor(between(0, 9)) }, () => (random() < 0.7 ? 1 : random() < 0.8 ? 0 : 0.5));
    sameRound(learner, mask, [1, 1, 0, 0, 0.5][i % 5]!, recent);
  }
  // The floors, a new learner, and a surprise large enough to move the volatility.
  sameRound({ r: 5, rd: 200, vol: 0.06 }, { r: 0, rd: 60, vol: 0.06 }, 0, []);
  sameRound(newLearnerRating(), newMaskRating(100), 1, [1, 1, 1, 1, 1, 1]);
  sameRound({ r: 1500, rd: 80, vol: 0.12 }, { r: -300, rd: 40, vol: 0.06 }, 0, [0, 0]);
});

test("the test above sees an equation that is wrong", () => {
  const { blocks } = latex(page("rating", "en"));
  const [learner, mask] = [{ r: 700, rd: 150, vol: 0.06 }, newMaskRating(500)];
  const of = (tex: string[]) => new Equations(tex).from({ r: learner.r, RD: learner.rd, sigma: learner.vol, r_mask: mask.r, RD_mask: mask.rd, s: 1, n: 2, m: 0, x_0: root }).get("r_after");
  const right = playRound2(learner, mask, 1, [0, 1]).learner.after.r;
  near(of(blocks), right, 1e-3, "r");
  for (const [from, to] of [["3\\varphi_j^2", "2\\varphi_j^2"], ["\\max(c \\cdot q", "\\min(c \\cdot q"], ["+ w \\cdot (r' - r)", "+ (r' - r)"]] as const) {
    assert.ok(blocks.some((b) => b.includes(from)), from);
    assert.ok(Math.abs(of(blocks.map((b) => b.replace(from, to))) - right) > 0.1, from);
  }
});

test("time away", () => {
  for (const [rd, days] of [[80, 0.5], [80, 30], [120, 400], [340, 5000]] as const) {
    const at = { r: 700, rd, vol: 0.06 };
    near(rating.from({ r: at.r, RD: rd, sigma: at.vol, t: days }).get("RD_today"), rdAfterAbsence2(at, days), 1e-9, `${rd}, ${days} days`);
  }
});

test("changing device", () => {
  const at = "2026-12-23T10:00:00.000Z";
  const [here, there] = ["p0000000000000001", "p0000000000000002"];
  const learner = (r: number, plays: number, unconfirmed?: number) =>
    ({ _key: "l", createdAt: at, known: [], languages: plays ? { fr: { rating: { r, rd: 90, vol: 0.06 }, plays, lastPlayedAt: at, recent: [], unconfirmed } } : {} }) as unknown as LearnerDoc;
  for (const [r, plays, saved, rounds, unconfirmed] of [[300, 0, 912, 40, 0], [300, 0, 318, 5, 0], [700, 30, 731, 90, 0], [700, 30, 731, 90, 9], [500, 120, 1400, 60, 3]] as const) {
    const claim: ProgressLanguage = { language: "fr", rating: saved, deviation: 85, volatility: 60_000, lastPlayedAt: at, parts: [{ id: there, rounds, undone: 0 }] };
    const taken = takeUp(learner(r, plays, unconfirmed), here, { languages: [claim], hidden: [], courses: [] }).languages!.fr!;
    // Without rounds here, the account's level stands. The page gives the mean before it is rounded.
    const level = plays ? Math.round(rating.from({ N_1: plays, r_1: r, N_2: rounds, r_2: saved }).get("r_saved")) : saved;
    const deviation = plays ? Math.round(rating.from({ N_1: plays, r_1: 90, N_2: rounds, r_2: 85 }).get("r_saved")) : 85;
    assert.equal(taken.rating.r, level);
    const values = rating.from({ r_saved: level, RD_saved: deviation, r_here: r });
    assert.equal(taken.rating.rd, values.get("RD_takenup"));
    assert.equal(taken.unconfirmed, Math.max(unconfirmed, values.get("R")));
  }
});

// ---- the choice of the gap ---------------------------------------------------------------------

test("where a new gap starts, the target, the range, the chance of finding it, the longer words", () => {
  for (const L of [2, 4, 5, 8, 12]) for (let h = 1; h < L; h++) for (const D of [null, 0, 735]) {
    const start = settings.from({ h, L, D: D ?? LEARNING_SETTINGS.ungraded }).get("r_start");
    assert.equal(Math.round(start), gapStart("b".repeat(L), "en", { start: 0, end: h }, D), `${h} of ${L}, ${D}`);
  }
  const [range, chance, ...rest] = [settings.others.find((s) => s.relation === "\\le")!, settings.others.find((s) => s.relation === "\\propto")!, ...settings.others.slice(2)];
  assert.equal(rest.length, 0);
  for (let i = 0; i < 500; i++) {
    const r = between(0, 2200);
    const r_mask = r - between(200, 400);
    const values = settings.from({ r, r_mask, L: 10 });
    const target = learnerTarget(r);
    assert.equal(values.get("r_target"), target);
    assert.equal(values.side(range.left) <= values.side(range.right), inRange(r_mask, target));
    near(values.get("k"), longerWords(target), 1e-9, `k at ${r}`);
    near(values.side(chance.right), 10 ** longerWords(target), 1e-9, `long words at ${r}`);
  }
  near(settings.from({ r: 700, r_mask: learnerTarget(700) }).get("P"), targetSuccess(), 1e-12, "P at the target");
});

// ---- the numbers given as examples -------------------------------------------------------------

/** The numbers of the rows of a table under a heading, decimal commas and typographic minus read. */
function rows(markdown: string, id: string, table = 0): number[][] {
  const html = renderDoc(markdown, undefined, () => "");
  const from = html.slice(html.indexOf(`id="${id}"`));
  assert.ok(from.length < html.length, id);
  const body = [...from.matchAll(/<tbody>([\s\S]*?)<\/tbody>/g)][table]![1]!;
  return [...body.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((m) =>
    [...m[1]!.replace(/<[^>]*>/g, " ").matchAll(/[+−]?\d+(?:[.,]\d+)?/g)].map((n) => Number(n[0].replace("−", "-").replace(",", "."))));
}
const round = (x: number, digits: number) => Number(x.toFixed(digits));

for (const language of LANGUAGES) {
  const at = (en: string, fr: string) => (language === "en" ? en : fr);

  test(`${language}: the worked rounds are those the code plays`, () => {
    const markdown = page("rating", language);
    const unknown = [[350, 1, []], [350, 1, [1, 1, 1, 1]], [350, 0, []], [350, 0, [0, 1]], [80, 1, []], [80, 0, []]] as const;
    assert.deepEqual(rows(markdown, at("while-your-level-is-unknown", "tant-que-votre-niveau-est-inconnu")), unknown.map(([rd, score, recent]) => {
      const { learner, mask } = playRound2({ r: 300, rd: 350, vol: 0.06 }, { r: 300, rd, vol: 0.06 }, score, recent);
      return [rd, round(learner.weight, 2), round(learner.after.r, 1), round(learner.after.rd, 1), round(mask.after.r, 1), round(mask.after.rd, 1)];
    }));

    const settled = { r: 700, rd: GLICKO2.rdMinLearner, vol: 0.06 };
    const id = at("once-your-level-is-settled", "une-fois-votre-niveau-établi");
    const gaps = [80, 350].map((rd) => ({ rd, play: (score: number) => playRound2(settled, { r: learnerTarget(700), rd, vol: 0.06 }, score) }));
    assert.deepEqual(rows(markdown, id), gaps.map(({ rd, play }) => {
      const { own } = byThePage(settled, { r: learnerTarget(700), rd, vol: 0.06 }, 1);
      return [rd, own.get("RD_seen"), round(own.call("g", own.get("varphi_j")), 3), round(play(1).learner.expected, 3), round(own.get("varphi'"), 3), round(play(1).learner.weight, 2)];
    }));
    assert.deepEqual(rows(markdown, id, 1), gaps.map(({ rd, play }) => {
      const [won, lost] = [play(1), play(0)];
      const points = (x: typeof won) => [round(x.learner.after.r - 700, 1), round(x.learner.after.r, 1)];
      const after = (x: typeof won) => [round(x.mask.after.r, 1), round(x.mask.after.rd, 1)];
      return [rd, ...points(won), ...points(lost), ...after(won), ...after(lost)];
    }));
  });

  test(`${language}: where the gaps of the table start`, () => {
    const gaps = [[1, 8], [2, 8], [2, 4], [4, 5], [7, 8]] as const;
    assert.deepEqual(rows(page("difficulty", language), at("starting-difficulty", "la-difficulté-de-départ")).map((r) => r.at(-1)),
      gaps.map(([h, L]) => gapStart("b".repeat(L), "en", { start: 0, end: h }, null)));
  });
}

test("the figures given in the text", () => {
  const says = (slug: string, ...what: string[]) => {
    const text = page(slug, "en").replace(/\s+/g, " ");
    for (const w of what) assert.ok(text.includes(w), w);
  };
  const cost = (recent: number[]) => GLICKO2.learnerRating - playRound2(newLearnerRating(), newMaskRating(learnerTarget(GLICKO2.learnerRating)), 0, recent).learner.after.r;
  let learner = newLearnerRating();
  const levels = Array.from({ length: 7 }, (_, i) => (learner = playRound2(learner, newMaskRating(learnerTarget(learner.r)), 1, Array<number>(i).fill(1)).learner.after).r);
  says("rating", `gains about ${Math.round(levels[0]! - GLICKO2.learnerRating)} points`, `to about ${Math.round(levels[6]! / 25) * 25}.`,
    `costs about ${Math.round(cost([]))}, a second one right after about ${Math.round(cost([0]))}.`);
  const certainty = (rd: number) => round(byThePage({ r: 700, rd, vol: 0.06 }, newMaskRating(learnerTarget(700)), 1).own.get("c"), 2);
  says("rating", `$c = ${certainty(GLICKO2.rdNew)}$ for a new learner, and $c = ${certainty(GLICKO2.rdMinLearner)}$ for a settled one`);
  const chance = (d: number) => Math.round(settings.from({ r: 700, r_mask: learnerTarget(700) + d }).get("P") * 100);
  const { nearMask } = LEARNING_SETTINGS;
  says("next-exercise", `${chance(0)} % at the target, ${chance(nearMask)} % at the hard end of the range and ${chance(-nearMask)} % at the easy one`);
});
