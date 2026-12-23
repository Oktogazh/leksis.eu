import { useEffect, useRef, useState, type MutableRefObject, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { cleanSegmentText, COURSE_LIMITS, formatTimecode, SEGMENT_MAX_GRAPHEMES, type EditorSentencesResponse, type LessonLink, type LessonMedia, type LessonSentence } from "@leksis/types";
import { withText } from "../../lib/course-client";
import { dataText } from "../../lib/data-texts";
import { useLanguageName } from "../../lib/language-names";
import { oneLine } from "../../lib/segment-check";
import { roundSecond } from "../../lib/timecode-edit";
import type { LessonPlayerHandle } from "../LessonPlayer";
import { CARD, Confirm, Field, FIELD, SECONDARY } from "./parts";

/** A name nobody chooses: the sentence keeps it, and by it its address, whatever its words become. */
const newId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) => (n % 36).toString(36)).join("");

const byStart = (a: LessonSentence, b: LessonSentence) => a.start - b.start;

/** Seconds, given to `onChange` only when they are a number. */
function SecondField({ label, now, value, max, onChange, onNow }: { label: string; now: string; value: number; max: number | undefined; onChange: (second: number) => void; onNow: (() => void) | null }) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <Field label={label}>
      {(id) => (
        <div className="flex items-center gap-2">
          <input
            id={id}
            type="number"
            inputMode="decimal"
            min={0}
            max={max}
            step={0.1}
            value={typed ?? value}
            onChange={(e) => {
              setTyped(e.target.value);
              const second = e.target.valueAsNumber;
              if (Number.isFinite(second) && second >= 0) onChange(Math.round(second * 1000) / 1000);
            }}
            onBlur={() => setTyped(null)}
            className={`${FIELD} max-w-28 font-mono text-sm`}
          />
          {onNow && (
            <button type="button" aria-label={now} title={now} onClick={onNow} className={SECONDARY}>
              {t("editor.fromRecording.now")}
            </button>
          )}
          <span className="font-mono text-xs text-content-muted">{formatTimecode(value)}</span>
        </div>
      )}
    </Field>
  );
}

/**
 * The sentences of a lesson written from its recording: where each starts and ends, what is said, and its
 * translations. They are part of the lesson's draft; publishing gives them an address (ADR-0025).
 */
export function RecordingSentences({
  sentences,
  teaches,
  languages,
  media,
  player,
  stopped,
  links,
  corpora,
  replaced,
  own,
  onChange,
}: {
  sentences: readonly LessonSentence[];
  teaches: string;
  /** Of the course's texts. */
  languages: readonly string[];
  media: LessonMedia | undefined;
  player: RefObject<LessonPlayerHandle>;
  /** Called by the page when the player pauses. */
  stopped: MutableRefObject<() => void>;
  /** Of the text shown: its moments may become sentences. */
  links: readonly LessonLink[];
  corpora: EditorSentencesResponse["corpora"];
  /** One of them was marked on a recording that another one replaced since. */
  replaced: boolean;
  /** Ids of the sentences of this lesson, those just taken out included. */
  own: ReadonlySet<string>;
  onChange: (sentences: LessonSentence[]) => void;
}) {
  const { t } = useTranslation();
  const name = useLanguageName();
  const [start, setStart] = useState<number | null>(null);
  const [early, setEarly] = useState(false);
  const [playing, setPlaying] = useState(false);
  const fresh = useRef<string | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const excerpt = useRef<ReturnType<typeof setInterval>>();

  useEffect(() => {
    const timer = setInterval(() => setPlaying(player.current?.playing() ?? false), 200);
    return () => {
      clearInterval(timer);
      clearInterval(excerpt.current);
    };
  }, [player]);
  useEffect(() => {
    stopped.current = () => clearInterval(excerpt.current);
    return () => {
      stopped.current = () => undefined;
    };
  }, [stopped]);
  // A mark is a moment of the file it was made on.
  useEffect(() => setStart(null), [media?.url]);
  useEffect(() => {
    if (!fresh.current) return;
    list.current?.querySelector<HTMLElement>(`[data-sentence="${fresh.current}"] [data-text]`)?.focus();
    fresh.current = null;
  }, [sentences]);

  const now = () => roundSecond(player.current!.now(), media!.duration);
  const full = sentences.length >= COURSE_LIMITS.sentences;
  const add = (s: Omit<LessonSentence, "id">) => {
    const id = newId();
    fresh.current = id;
    onChange([...sentences, { id, ...s }].sort(byStart));
  };
  const mark = () => {
    if (!player.current || !media) return;
    const at = now();
    if (start === null) return setStart(at);
    if (at <= start) return setEarly(true);
    player.current.pause();
    setStart(null);
    setEarly(false);
    add({ start, end: at, text: "" });
  };
  const change = (id: string, part: Partial<LessonSentence>) => onChange(sentences.map((s) => (s.id === id ? { ...s, ...part } : s)));

  /** From its start to its end, unless something else is played meanwhile. */
  const hear = (s: LessonSentence) => {
    const p = player.current;
    if (!p) return;
    clearInterval(excerpt.current);
    p.goTo(s.start, true);
    excerpt.current = setInterval(() => {
      const at = player.current?.now() ?? -1;
      if (at < s.start - 0.5 || at > s.end + 1.5) clearInterval(excerpt.current);
      else if (at >= s.end) player.current!.pause();
    }, 30);
  };

  const starts = new Set(sentences.map((s) => s.start));
  const moments = [...new Map(links.flatMap((l) => (l.kind === "time" ? [[l.second, l.text] as const] : [])).reverse())].sort(([a], [b]) => a - b);
  const left = media ? moments.filter(([second]) => !starts.has(second) && second < media.duration) : [];
  const endOf = (second: number) => moments.find(([m]) => m > second)?.[0] ?? media!.duration;
  /** Where a sentence with these words is already, outside this lesson. */
  const elsewhere = (s: LessonSentence) => {
    const text = cleanSegmentText(s.text).toLowerCase();
    if (!text) return null;
    for (const c of corpora) {
      const same = c.sentences.find((x) => (!x.id || !own.has(x.id)) && cleanSegmentText(x.text).toLowerCase() === text);
      if (same) return { corpus: dataText(c.title), address: same.address };
    }
    return null;
  };

  return (
    <section className="space-y-3 pt-3">
      <div>
        <h2 ref={heading} tabIndex={-1} className="text-xl font-semibold text-content">{t("editor.fromRecording.title")}</h2>
        <p className="mt-1 text-sm text-content-muted">{t("editor.fromRecording.note")}</p>
      </div>
      {replaced && (
        <p role="status" className="text-sm text-warning">
          {t("editor.fromRecording.replaced")}
        </p>
      )}
      {media && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => player.current?.toggle()} className={SECONDARY}>
            {t(playing ? "lesson.pause" : "lesson.play")}
          </button>
          <button type="button" disabled={full} onClick={mark} className={`${SECONDARY} ${start === null ? "" : "border-primary font-medium text-primary"}`}>
            {t(start === null ? "editor.fromRecording.start" : "editor.fromRecording.end")}
          </button>
          {start !== null && (
            <button
              type="button"
              onClick={() => {
                setStart(null);
                setEarly(false);
              }}
              className={SECONDARY}
            >
              {t("editor.cancel")}
            </button>
          )}
          <p role="status" className={`basis-full text-sm ${early ? "text-warning" : "text-content"}`}>
            {start !== null && t(early ? "editor.fromRecording.endFirst" : "editor.fromRecording.started", { second: start })}
          </p>
        </div>
      )}
      <ul ref={list} className="space-y-3">
        {sentences.map((s, i) => {
          const n = i + 1;
          const twice = elsewhere(s);
          const into = [...new Set([...languages, ...Object.keys(s.translations ?? {})])].filter((l) => l !== teaches);
          return (
            <li key={s.id} data-sentence={s.id} className={`${CARD} space-y-3`}>
              <div className="flex flex-wrap items-end gap-3">
                <SecondField label={t("editor.fromRecording.from")} now={t("editor.fromRecording.nowStart", { n })} value={s.start} max={media?.duration} onChange={(x) => change(s.id, { start: x })} onNow={media ? () => change(s.id, { start: now() }) : null} />
                <SecondField label={t("editor.fromRecording.to")} now={t("editor.fromRecording.nowEnd", { n })} value={s.end} max={media?.duration} onChange={(x) => change(s.id, { end: x })} onNow={media ? () => change(s.id, { end: now() }) : null} />
                {media && (
                  <button type="button" disabled={s.end <= s.start} aria-label={t("editor.fromRecording.hearLabel", { n })} onClick={() => hear(s)} className={SECONDARY}>
                    {t("editor.fromRecording.hear")}
                  </button>
                )}
                <Confirm label={t("editor.remove")} name={t("editor.fromRecording.removeLabel", { n })} question={t("editor.fromRecording.removeConfirm")} onConfirm={() => {
                  clearInterval(excerpt.current);
                  onChange(sentences.filter((x) => x.id !== s.id));
                  heading.current?.focus({ preventScroll: true });
                }} />
              </div>
              <Field label={t("editor.fromRecording.text", { language: name(teaches) })}>
                {(id) => (
                  <textarea
                    id={id}
                    data-text
                    rows={2}
                    lang={teaches}
                    dir="auto"
                    value={s.text}
                    maxLength={SEGMENT_MAX_GRAPHEMES}
                    onChange={(e) => change(s.id, { text: oneLine(e.target.value) })}
                    onBlur={() => cleanSegmentText(s.text) !== s.text && change(s.id, { text: cleanSegmentText(s.text) })}
                    className={FIELD}
                  />
                )}
              </Field>
              {twice && <p className="text-sm text-warning">{t("editor.fromRecording.elsewhere", twice)}</p>}
              {into.map((l) => (
                <Field key={l} label={t("editor.fromRecording.translation", { language: name(l) })}>
                  {(id) => (
                    <textarea
                      id={id}
                      rows={2}
                      lang={l}
                      dir="auto"
                      value={s.translations?.[l] ?? ""}
                      maxLength={SEGMENT_MAX_GRAPHEMES}
                      onChange={(e) => {
                        const translations = withText(s.translations, l, oneLine(e.target.value));
                        const { translations: _before, ...rest } = s;
                        void _before;
                        onChange(sentences.map((x) => (x.id === s.id ? (Object.keys(translations).length ? { ...rest, translations } : rest) : x)));
                      }}
                      className={FIELD}
                    />
                  )}
                </Field>
              ))}
            </li>
          );
        })}
      </ul>
      {left.length > 0 && (
        <details className={CARD}>
          <summary className="cursor-pointer font-medium text-content">{t("editor.fromRecording.fromText")}</summary>
          <p className="mt-1 text-sm text-content-muted">{t("editor.fromRecording.fromTextNote")}</p>
          <ul className="mt-2 max-h-80 divide-y overflow-y-auto">
            {left.map(([second, phrase]) => (
              <li key={second} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <span className="font-mono text-xs text-content-muted">{formatTimecode(second)}</span>
                <span dir="auto" className="min-w-0 flex-1 basis-40 break-words text-content">
                  {phrase}
                </span>
                <button
                  type="button"
                  disabled={full}
                  aria-label={`${t("editor.fromRecording.use")}: ${phrase}`}
                  onClick={() => add({ start: second, end: endOf(second), text: cleanSegmentText(oneLine(phrase)) })}
                  className={SECONDARY}
                >
                  {t("editor.fromRecording.use")}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
