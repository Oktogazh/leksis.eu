import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { newLearnerRating } from "@leksis/glicko";
import { useLoginPrompt } from "../auth/LoginPrompt";
import { useSession } from "../auth/SessionProvider";
import { Chip } from "../components/Chips";
import { languageRows } from "../components/LanguageChooser";
import { LanguageSearchBar } from "../components/LanguageSearchBar";
import { Level, useMoves } from "../components/LevelMoves";
import { hintLanguages } from "../lib/hint-language";
import { useLanguageName } from "../lib/language-names";
import { textDirection } from "../lib/language-search";
import { fetchPlayableLanguages, fetchPlugins, fetchWelcome, localState, type Round } from "../lib/learn-client";
import { LearnerProvider } from "../lib/learner";
import { usePageTitle } from "../lib/page-title";
import { welcomeLearner } from "../lib/welcome-learner";
import { PlayPage } from "./PlayPage";

const BEGIN = newLearnerRating().r;

/**
 * The first visit to Play (ADR-0052): the languages, then in each of them the first word of its first sentence, written in full
 * above the gap, so that everybody finds it and sees what is asked. The level goes from 0 to where everybody begins. A
 * language without such a sentence goes straight to Play.
 */
export function WelcomePage({ onEnd }: { onEnd: (chosen: string[]) => void }) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [rounds, setRounds] = useState<Round[] | null>(null);
  const start = (languages: string[], all: (Round | null)[]) => {
    const found = all.filter((r) => r !== null);
    setChosen(languages);
    if (found.length) setRounds(found);
    else onEnd(languages);
  };
  return rounds ? <FirstWords rounds={rounds} onEnd={() => onEnd(chosen)} /> : <Languages onStart={start} onLater={() => onEnd([])} />;
}

function Languages({ onStart, onLater }: { onStart: (languages: string[], rounds: (Round | null)[]) => void; onLater: () => void }) {
  const { t, i18n } = useTranslation();
  const name = useLanguageName();
  const { status, profile } = useSession();
  const { requestLogin } = useLoginPrompt();
  const [playable, setPlayable] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  /** Taught by a course: said first, since that is the easiest way in. */
  const [taught, setTaught] = useState<string[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  usePageTitle(t("nav.play"));

  useEffect(() => {
    fetchPlayableLanguages().then((r) => setPlayable(r.languages.map((l) => l.language)), () => setFailed(true));
    fetchPlugins().then((r) => setTaught([...new Set(r.plugins.flatMap((p) => (p.course && p.visibility === "public" ? [p.course.teaches] : [])))]), () => undefined);
  }, []);

  const courses = useMemo(() => taught.filter((l) => playable?.includes(l)).sort((a, b) => name(a).localeCompare(name(b))), [taught, playable, name]);
  const toggle = (language: string) => setChosen((c) => (c.includes(language) ? c.filter((l) => l !== language) : [...c, language]));

  async function begin() {
    setBusy(true);
    const known = profile?.languages ?? [];
    const rounds = await Promise.all(
      chosen.map((study) => fetchWelcome(study, hintLanguages({ study, chosen: localState().hint, lessons: null, shown: i18n.language, known, browser: navigator.languages })).catch(() => null)),
    );
    onStart(chosen, rounds);
  }

  return (
    <main id="main-content" className="mx-auto w-full max-w-3xl flex-1 px-4 py-4 sm:px-6 sm:py-6">
      <h1 className="text-2xl font-semibold tracking-tight text-content">{t("welcome.title")}</h1>
      <section className="mt-4 space-y-5 rounded-2xl border bg-surface p-4 sm:p-5">
        <div>
          <h2 className="text-lg font-semibold text-content">{t("welcome.which")}</h2>
          <p className="mt-1 text-sm text-content-muted">{t("welcome.several")}</p>
        </div>
        {chosen.some((l) => !courses.includes(l)) && (
          <ul className="flex flex-wrap gap-2" aria-label={t("welcome.chosen")}>
            {chosen.filter((l) => !courses.includes(l)).map((l) => (
              <li key={l}>
                <Chip here onClick={() => toggle(l)}>
                  <bdi lang={l}>{name(l)}</bdi> <span aria-hidden>×</span>
                </Chip>
              </li>
            ))}
          </ul>
        )}
        {courses.length > 0 && (
          <div>
            <h3 className="mb-2 text-sm font-medium text-content">{t("welcome.withCourse")}</h3>
            <ul className="flex flex-wrap gap-2">
              {courses.map((l) => (
                <li key={l}>
                  <Chip here={chosen.includes(l)} onClick={() => toggle(l)}>
                    <bdi lang={l}>{name(l)}</bdi>
                  </Chip>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="[&_input]:text-base [&_ul]:max-h-[30dvh]">
          <h3 className="mb-2 text-sm font-medium text-content">{t("welcome.all")}</h3>
          {playable ? (
            <LanguageSearchBar languages={languageRows(playable, i18n.language, name)} exclude={[...chosen, ...courses]} onSelect={toggle} limit={playable.length} />
          ) : (
            <p className={`text-sm ${failed ? "text-danger" : "text-content-muted"}`}>{t(failed ? "welcome.noList" : "learn.languagesLoading")}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={busy || !chosen.length} onClick={() => void begin()} className="rounded-lg bg-primary px-5 py-2 font-medium text-primary-fg hover:bg-primary-hover disabled:opacity-50">
            {t("welcome.start")}
          </button>
          <button type="button" onClick={onLater} className="rounded-lg border bg-surface px-4 py-2 text-content hover:border-primary">
            {t("welcome.later")}
          </button>
        </div>
      </section>
      {status !== "connected" && (
        <p className="mt-4 text-sm text-content-muted">
          {t("welcome.account")}{" "}
          <button type="button" onClick={() => requestLogin()} className="font-medium text-primary hover:underline">
            {t("auth.logIn")}
          </button>
        </p>
      )}
    </main>
  );
}

function FirstWords({ rounds, onEnd }: { rounds: Round[]; onEnd: () => void }) {
  const { t } = useTranslation();
  const name = useLanguageName();
  const [at, setAt] = useState(0);
  /** How many were completed: the one on screen too, once its answer is given. */
  const [done, setDone] = useState(0);
  const row = useRef<HTMLDivElement>(null);
  const { points, moved } = useMoves(row);
  const round = rounds[at]!;
  const { language, text } = round.item;
  const last = at === rounds.length - 1;
  const learner = useMemo(
    () => welcomeLearner(round, { over: () => setDone(at + 1), next: () => (last ? onEnd() : setAt(at + 1)) }),
    // Not onEnd: it is new at each render, and does the same.
    [round, at, last],
  );
  const found = done > at;
  return (
    <LearnerProvider value={learner}>
      <PlayPage
        key={language}
        course={null}
        welcome={
          <>
            <div ref={row} className="relative mb-3">
              {points}
              <ul className="flex flex-wrap gap-2 py-1">
                {rounds.map(({ item: { language: l } }, i) => (
                  <li key={l} aria-current={i === at || undefined} className={`look-pill flex items-baseline gap-2 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm ${i === at ? "border-primary bg-primary/10 font-medium text-content" : "bg-surface text-content-muted"}`}>
                    <bdi lang={l}>{name(l)}</bdi>
                    <Level value={i < done ? BEGIN : 0} onMove={i === at ? moved : undefined} />
                  </li>
                ))}
              </ul>
            </div>
            <div className="mb-4 space-y-2" aria-live="polite">
              <h2 className="text-lg font-semibold text-content">{t(found ? "welcome.begins" : "welcome.first", { level: BEGIN })}</h2>
              {found ? (
                <p className="text-content-muted">{t(last ? "welcome.ready" : "welcome.nextLanguage")}</p>
              ) : (
                <>
                  <p className="font-serif text-xl text-content" lang={language} dir={textDirection(language)}>{text}</p>
                  {round.hint && <p className="text-content-muted" lang={round.hint.language} dir={textDirection(round.hint.language)}>{round.hint.text}</p>}
                  <p className="text-content">{t("welcome.complete")}</p>
                </>
              )}
            </div>
          </>
        }
      />
    </LearnerProvider>
  );
}
