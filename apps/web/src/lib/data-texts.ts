// English texts that do not come from the app's code: descriptions of the plugins Leksis ships, what the
// course check says, errors of the API. Their translations are interface texts like the others.
//
// A description or an error is recognised by its English: one that changed on the server, or that nobody
// translated, is shown as it is, never with the translation of another text.

import i18n, { type ParseKeys } from "i18next";
import type { CourseIssue, RefusedContent } from "@leksis/types";
import en from "../i18n/locales/en.json";
import { HttpError, OfflineError } from "./http-error";

type Key = ParseKeys;
const t = (key: Key, values: Record<string, string | number> = {}): string => i18n.t(key as "docs.label", values);

function byText(section: object, prefix: string, out = new Map<string, Key>()): Map<string, Key> {
  for (const [key, value] of Object.entries(section) as [string, string | object][]) {
    if (typeof value === "string") out.set(value, `${prefix}.${key}` as Key);
    else byText(value, `${prefix}.${key}`, out);
  }
  return out;
}
const CATALOGUE = byText(en.catalogue, "catalogue");
const ERRORS = byText(en.serverErrors.known, "serverErrors.known");

/** A title, description or reference of a plugin or a corpus, in the interface's language if it is translated. */
export function dataText(text: string): string {
  const key = CATALOGUE.get(text);
  return key ? t(key) : text;
}

/** Why a call failed. An error without a translation is named by its kind, rather than shown in English. */
export function errorText(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  const known = ERRORS.get(message);
  if (known) return t(known);
  if (i18n.language === "en") return message;
  if (err instanceof OfflineError) return t("serverErrors.known.unreachable");
  if (!(err instanceof HttpError)) return t("serverErrors.unexpected");
  if (err.status === 401) return t("serverErrors.account");
  if (err.status === 429) return t("serverErrors.known.tooMany");
  return t("serverErrors.other", { status: err.status });
}

const camel = (path: string) => path.replace(/\.(\w)/g, (_, c: string) => c.toUpperCase());

/** `media.url`, `title.fr` or `lesson 3 (fr)`; the place of a lesson in the list is left out. */
export function placeText(at: string): string {
  const lesson = /^lesson (\S+?)(?: \((\S+)\))?$/.exec(at);
  if (lesson) return lesson[2] ? t("courseCheck.places.lessonIn", { lesson: lesson[1]!, language: lesson[2] }) : t("courseCheck.places.lesson", { lesson: lesson[1]! });
  const field = at.replace(/^lessons\[\d+\]\.?/, "");
  const sentence = /^sentences\[(\d+)\]/.exec(field);
  if (sentence) return t("courseCheck.places.sentence", { n: Number(sentence[1]) + 1 });
  const chapter = /^chapters\[(\d+)\]/.exec(field);
  if (chapter) return t("courseCheck.places.chapter", { n: Number(chapter[1]) + 1 });
  const inLanguage = /^(title|text)\.(.+)$/.exec(field);
  if (inLanguage) return t(`courseCheck.places.${inLanguage[1] as "title" | "text"}In`, { language: inLanguage[2]! });
  const key = camel(field);
  return Object.hasOwn(en.courseCheck.places, key) ? t(`courseCheck.places.${key as keyof typeof en.courseCheck.places}`) : field;
}

/** An API older or newer than this page may send a message it has no name for: its English is shown. */
export const issueText = (i: CourseIssue): string =>
  i.id && Object.hasOwn(en.courseCheck.messages, i.id) ? t(`courseCheck.messages.${i.id}`, i.values) : i.message;

/** Why the server refused to save: its reasons when it gives them. */
export function refusalText(err: unknown): string {
  const issues = err instanceof HttpError ? (err.body as RefusedContent | null)?.issues : undefined;
  if (!issues?.length || i18n.language === "en") return errorText(err);
  // A deleted lesson's name is said by the message itself.
  return issues.map((i) => (i.code === "retired-lesson" ? issueText(i) : t("courseCheck.issue", { place: placeText(i.at), message: issueText(i) }))).join(" ; ");
}
