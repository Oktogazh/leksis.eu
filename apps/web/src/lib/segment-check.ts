import type { TFunction } from "i18next";
import { INTERFACE_CORPUS, interfaceTextProblem, SEGMENT_MAX_GRAPHEMES, segmentTextProblem } from "@leksis/types";
import { english } from "../i18n";

/** Why a text cannot be saved for a sentence, in words; empty when it can. */
export function whyNot(t: TFunction, corpus: string, label: string | null, language: string, text: string): string {
  const wrong = segmentTextProblem(text);
  if (wrong) return t(`translating.problem.${wrong}`, { max: SEGMENT_MAX_GRAPHEMES });
  if (corpus !== INTERFACE_CORPUS || !label || english[label] === undefined) return "";
  const p = interfaceTextProblem(english, label, text, language);
  if (p?.missing.length) return t("translating.problem.missingMark", { marks: p.missing.join(" ") });
  if (p?.unknown.length) return t("translating.problem.unknownMark", { marks: p.unknown.join(" ") });
  return "";
}

/** One sentence, one line: a pasted line break is a space. */
export const oneLine = (text: string): string => text.replace(/\s*[\n\r\u2028\u2029]+\s*/g, " ");
