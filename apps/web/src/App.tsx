import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { rememberedAccount } from "./auth/restore";
import { useSession } from "./auth/SessionProvider";
import { LoginPromptProvider } from "./auth/LoginPrompt";
import { Header } from "./components/Header";
import { Footer } from "./components/Footer";
import { MenuColumn } from "./components/Menu";
import { LoadingScreen } from "./components/LoadingScreen";
import { HomePage } from "./pages/HomePage";
import { LearnPage } from "./pages/LearnPage";
import { PlayPage } from "./pages/PlayPage";
import { StorePage } from "./pages/StorePage";
import { ProgressPage } from "./pages/ProgressPage";
import { ActivityPage } from "./pages/ActivityPage";
import { LeaderboardsPage } from "./pages/LeaderboardsPage";
import { PluginPage } from "./pages/PluginPage";
import { LessonPage } from "./pages/LessonPage";
import { EditCoursePage } from "./pages/EditCoursePage";
import { EditLessonPage } from "./pages/EditLessonPage";
import { StartCoursePage } from "./pages/StartCoursePage";
import { AddPluginPage } from "./pages/AddPluginPage";
import { AddSentencesPage } from "./pages/AddSentencesPage";
import { TeachPage } from "./pages/TeachPage";
import { PreviewPage } from "./pages/PreviewPage";
import { LearnersPage } from "./pages/LearnersPage";
import { VersionsPage } from "./pages/VersionsPage";
import { CorpusPage } from "./pages/CorpusPage";
import { TranslatePage } from "./pages/TranslatePage";
import { DocsPage } from "./pages/DocsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { WelcomePage } from "./pages/WelcomePage";
import { useWelcome } from "./lib/welcome";
import { interfaceReady, subscribeInterface } from "./i18n";
import { fetchLanguages } from "./lib/api";
import { syncLessons } from "./lib/course-client";
import { learnerOwner } from "./lib/learner-owner";
import { linkAccount } from "./lib/account";
import { leaveDevice, useKeepDevice } from "./lib/notifications";
import { connectLearner, decideLearner, disconnectLearner, exchangeProgress, localState, onLocalChange } from "./lib/learn-client";
import { connectSettings } from "./lib/account-settings";
import { onDeletedElsewhere } from "./lib/delete-data";
import { connectPractice, progressChanged } from "./lib/practice";
import { fetchStatuses } from "./lib/corpus-client";
import { forgetExercise, keepExerciseFor } from "./lib/play-return";
import { forgetNext } from "./lib/translate-next";
import { connectTranslations, forgetPlaces } from "./lib/translations";
import { navigateTo, playPath, sectionFromLocation, type Section } from "./lib/routes";

/**
 * One surface for everyone (ADR-0017).
 *
 * Until v0.26 this branched: a connected user got the dictionary, everyone else
 * got a landing page, and any resource URL a logged-out visitor arrived on was
 * rewritten to "/" because there was no page behind it. That made every link
 * anyone shared — an entry, a language, a cited work — land a stranger on a
 * login form having silently thrown away what they clicked. A dictionary whose
 * links only work for people who already have accounts is not a dictionary that
 * can be cited, and citation is the whole point of publishing one.
 *
 * So `HomePage` now renders in both states and decides per affordance what a
 * reader without an account can do. What is *not* open is unchanged and is
 * enforced where it always was: every write goes browser → the author's own
 * PDS, so having no session is not a permission check that could be bypassed —
 * there is simply no repository to write to.
 *
 * Since the learning-first plan (ADR-0022) the root is Play; the dictionary (`HomePage`)
 * lives under /dictionary, unchanged otherwise.
 */
function useSection(): Section {
  const [section, setSection] = useState<Section>(sectionFromLocation);
  useEffect(() => {
    const onPopState = () => setSection(sectionFromLocation());
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);
  return section;
}

/**
 * Play, or the welcome for somebody who has never played. `linked`: the language of a link, `/#cy`. It is the same page:
 * what was begun or chosen there stays when the address no longer names a language.
 */
function Home({ linked }: { linked: string | null }) {
  const { state, end } = useWelcome();
  const asked = linked !== null || new URLSearchParams(window.location.search).get("study") !== null;
  if (state === "unknown" && !asked) return <main id="main-content" className="flex-1" />;
  return state === "yes" && !asked ? <WelcomePage onEnd={end} /> : <PlayPage key="/" course={null} linked={linked} />;
}

function SectionPage({ section }: { section: Section }) {
  switch (section.kind) {
    case "play":
      if (section.course === null && section.plugin === null) return <Home linked={section.language} />;
      return <PlayPage key={section.course ?? `/${section.plugin ?? ""}`} course={section.course} plugin={section.plugin} linked={section.language} />;
    case "learn":
      return <LearnPage course={section.course} language={section.language} />;
    case "store":
      return <StorePage />;
    case "teach":
      return <TeachPage />;
    case "add":
      return <AddSentencesPage key={section.corpus} corpus={section.corpus} />;
    case "bring":
      return <AddPluginPage />;
    case "start":
      return <StartCoursePage />;
    case "progress":
      return <ProgressPage language={section.language} />;
    case "leaderboards":
      return <LeaderboardsPage section={section} />;
    case "activity":
      return <ActivityPage />;
    case "plugin":
      return <PluginPage pluginKey={section.key} />;
    case "lesson":
      return <LessonPage key={`${section.plugin}/${section.lesson}`} plugin={section.plugin} lessonId={section.lesson} />;
    case "edit":
      return section.lesson === null ? (
        <EditCoursePage key={section.plugin} plugin={section.plugin} />
      ) : (
        <EditLessonPage key={`${section.plugin}/${section.lesson}`} plugin={section.plugin} lessonId={section.lesson} />
      );
    case "preview":
      return <PreviewPage key={`${section.plugin}/${section.revision ?? ""}`} plugin={section.plugin} page={section.page} lesson={section.lesson} revision={section.revision} />;
    case "learners":
      return <LearnersPage key={section.plugin} plugin={section.plugin} />;
    case "versions":
      return <VersionsPage key={section.plugin} plugin={section.plugin} />;
    case "corpus":
      return <CorpusPage key={`${section.key}/${section.language ?? ""}`} corpusKey={section.key} language={section.language} />;
    case "translate":
      return <TranslatePage section={section} />;
    case "docs":
      return <DocsPage page={section.page} />;
    case "settings":
      return <SettingsPage />;
    case "dictionary":
      return <HomePage />;
  }
}

export default function App() {
  const { t, i18n } = useTranslation();
  const { status, loggedOut, agent, did } = useSession();
  const section = useSection();
  /** The learner session is the connected account's: pages read it as soon as they show. */
  const [ready, setReady] = useState(false);
  /** Whose pages are shown: they start afresh once somebody logs out. */
  const [who, setWho] = useState<string | null>(null);
  /** The same, but already the account being opened again: an exercise or a lesson stays when it connects. */
  const [expected, setExpected] = useState<string | null>(null);
  const textsReady = useSyncExternalStore(subscribeInterface, interfaceReady);

  // Refreshes the kept language names (lib/language-names.ts). The kept ones serve until then,
  // and stay if this fails.
  useEffect(() => {
    fetchLanguages(i18n.language).catch(() => undefined);
  }, [i18n]);

  useEffect(() => {
    if (status === "loading") return;
    keepExerciseFor(did);
    // First: what leaves the pages below is not a choice of the account that was here.
    connectSettings(null, null, () => i18n.language);
    const former = learnerOwner();
    // Another account without a logout in between: nothing of the former one goes to it.
    if (did && former !== null && former !== did) {
      forgetPlaces();
      forgetNext();
    }
    if (did) connectLearner(did);
    else if (loggedOut && disconnectLearner()) {
      void leaveDevice();
      forgetPlaces();
      forgetNext();
      forgetExercise();
      if (sectionFromLocation().kind === "learn") navigateTo(playPath());
    }
    connectPractice(agent, did, async (account, record) => {
      // Lessons finished offline first, so that they are in what the server gives back.
      await syncLessons();
      return exchangeProgress(account, record);
    }, loggedOut, agent && did ? () => linkAccount(agent, did) : null, decideLearner);
    connectTranslations(agent, did, fetchStatuses);
    connectSettings(agent, did, () => i18n.language);
    setWho(did);
    setExpected(did ?? (loggedOut ? null : rememberedAccount()));
    setReady(true);
  }, [status, loggedOut, agent, did, i18n]);

  useEffect(() => onDeletedElsewhere(() => window.location.reload()), []);

  useKeepDevice(did);

  // A level, a course or a hidden language changed: the account's record follows.
  useEffect(() => {
    let last = localState().me;
    return onLocalChange(() => {
      const { me } = localState();
      if (me === last) return;
      const moved = JSON.stringify(me) !== JSON.stringify(last);
      last = me;
      if (moved) progressChanged();
    });
  }, []);

  // Hold the chrome back until we know whether a session was restored, so a
  // connected user never sees the logged-out header flash past; and, on a first visit, until the
  // texts are there, so nobody sees English flash past.
  if (status === "loading" || !ready || !textsReady) return <LoadingScreen />;

  return (
    <LoginPromptProvider>
      <div className="flex min-h-screen flex-col bg-canvas">
        {/* Visible only once focused. Every page here begins with the same
            search controls, so a keyboard or screen-reader user otherwise tabs
            through the language picker, the term box, the target picker and the
            kind tabs before reaching the entry they opened — on every entry. */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-fg"
        >
          {t("common.skipToContent")}
        </a>
        <Header section={section} />
        <div className="flex flex-1">
          <MenuColumn section={section} />
          <div className="flex min-w-0 flex-1 flex-col">
            <SectionPage key={(section.kind === "play" || section.kind === "lesson" ? expected : who) ?? ""} section={section} />
            <Footer />
          </div>
        </div>
      </div>
    </LoginPromptProvider>
  );
}
