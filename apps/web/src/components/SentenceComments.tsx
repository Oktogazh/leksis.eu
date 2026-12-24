import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../lib/data-texts";
import { cleanCommentText, COMMENT_MAX_GRAPHEMES, COMMENTS_LIMIT, commentTextProblem, type SentenceResponse } from "@leksis/types";
import { useLoginPrompt } from "../auth/LoginPrompt";
import { useSession } from "../auth/SessionProvider";
import { commentsOf, commentsVersion, deleteComment, hideComment, loadComments, onCommentsChange, sendComment, type ShownComment, type Thread } from "../lib/comments";
import { corpusPath } from "../lib/routes";
import { draft, keepDraft, placeOf, reasonOf, tell, wasTold } from "../lib/translations";
import { SentenceAuthor } from "./SentenceAuthor";

/**
 * What people say about a sentence in one language, oldest first. Comments are plain text: React writes
 * them as such, and an address in them is not a link. `folded`: closed, and read once opened.
 */
export function SentenceComments({ details, folded = false }: { details: SentenceResponse; folded?: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  if (!folded) return <Comments details={details} />;
  return (
    <details className="mt-4" onToggle={(e) => setOpen((was) => was || (e.currentTarget as HTMLDetailsElement).open)}>
      <summary className="cursor-pointer text-sm font-semibold text-content">{t("comments.title")}</summary>
      {open && <Comments details={details} untitled />}
    </details>
  );
}

function Comments({ details, untitled = false }: { details: SentenceResponse; untitled?: boolean }) {
  const { t } = useTranslation();
  const { agent, did, status } = useSession();
  const { corpus, language, address, owner } = details;
  useSyncExternalStore(onCommentsChange, commentsVersion);
  const thread: Thread = { corpus, language, address, did, owner: did !== null && did === owner ? agent : null };
  const found = commentsOf(thread);

  useEffect(() => {
    // Who reads is not known yet: the owner reads more than the others.
    if (status !== "connected" && status !== "disconnected") return;
    void loadComments({ corpus, language, address, did, owner: did !== null && did === owner ? agent : null });
  }, [corpus, language, address, did, owner, agent, status]);

  return (
    <section className={untitled ? "mt-2" : "mt-4"} aria-label={t("comments.title")}>
      {!untitled && <h2 className="text-sm font-semibold text-content">{found?.total ? t("comments.count", { number: found.total }) : t("comments.title")}</h2>}
      {!found && <p className="mt-2 text-sm text-content-muted">{t("common.loading")}</p>}
      {found?.failed && <p className="mt-2 text-sm text-content-muted">{t("comments.loadError")}</p>}
      {found && found.total > COMMENTS_LIMIT && <p className="mt-2 text-sm text-content-muted">{t("comments.latest", { number: COMMENTS_LIMIT })}</p>}
      {!!found?.comments.length && (
        <ol className="mt-2 space-y-3">
          {found.comments.map((c) => <Comment key={c.uri} comment={c} thread={thread} />)}
        </ol>
      )}
      <Write key={placeOf(corpus, language, address)} details={details} thread={thread} />
    </section>
  );
}

const quiet = "text-content-muted underline-offset-2 hover:text-content hover:underline disabled:opacity-50";

function Comment({ comment: c, thread }: { comment: ShownComment; thread: Thread }) {
  const { t, i18n } = useTranslation();
  const { agent, did } = useSession();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const why = useFailure();
  const [error, setError] = useState("");
  const mine = c.author === did;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(why(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <li className="border-l-2 pl-3 text-sm">
      <p className="text-xs text-content-muted">
        <SentenceAuthor author={c.author} link /> · <time dateTime={c.createdAt}>{new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" }).format(new Date(c.createdAt))}</time>
        {c.hidden && <span className="font-medium text-warning"> · {t("comments.hidden")}</span>}
      </p>
      <p dir="auto" className={`mt-0.5 overflow-hidden whitespace-pre-line break-words ${c.hidden ? "text-content-muted" : "text-content"}`}>{c.text}</p>
      {c.refused && <p className="mt-1 text-sm text-danger">{t(c.refused === "too-many" ? "comments.refused.too-many" : "comments.refused.other")}</p>}
      {agent && did && (mine || thread.owner) && (
        <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {mine && !asking && <button type="button" onClick={() => setAsking(true)} className={quiet}>{t("comments.delete")}</button>}
          {mine && asking && (
            <>
              <button type="button" autoFocus disabled={busy} onClick={() => void run(() => deleteComment(agent, did, c.uri))} className="font-medium text-danger hover:underline disabled:opacity-50">{t("comments.deleteForGood")}</button>
              <button type="button" onClick={() => setAsking(false)} className={quiet}>{t("comments.keep")}</button>
            </>
          )}
          {thread.owner && !mine && (
            <button type="button" disabled={busy} onClick={() => void run(() => hideComment(agent, thread, c.uri, !c.hidden))} className={quiet}>
              {t(c.hidden ? "comments.showAgain" : "comments.hide")}
            </button>
          )}
        </p>
      )}
      {error && <p role="alert" className="mt-1 text-sm text-danger">{error}</p>}
    </li>
  );
}

function Write({ details, thread }: { details: SentenceResponse; thread: Thread }) {
  const { t } = useTranslation();
  const { agent, did } = useSession();
  const { requestLogin } = useLoginPrompt();
  const why = useFailure();
  const { corpus, language, address, source, label } = details;
  // Kept in this browser like an unfinished sentence, through a login too.
  const place = `comments/${placeOf(corpus, language, address)}`;
  const [value, setValue] = useState(() => draft(place) ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const errorId = useId();

  function type(v: string) {
    setValue(v);
    setError("");
    keepDraft(place, v.trim() ? v : null);
  }
  async function send() {
    const text = cleanCommentText(value);
    if (!text || busy) return;
    const problem = commentTextProblem(text);
    if (problem) return setError(problem === "too-long" ? t("translating.problem.too-long", { max: COMMENT_MAX_GRAPHEMES }) : t(`translating.problem.${problem}`));
    if (!agent || !did) return requestLogin(t("comments.loginReason"));
    setBusy(true);
    setError("");
    try {
      await sendComment(agent, did, thread, text, { corpus, address, language: source.language, text: source.text, url: window.location.origin + corpusPath(corpus), ...(label && { label }) });
      tell("comments");
      type("");
    } catch (err) {
      setError(why(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
      className="mt-3"
    >
      <textarea
        value={value}
        onChange={(e) => type(e.target.value)}
        readOnly={busy}
        rows={value ? 3 : 1}
        dir="auto"
        aria-label={t("comments.field")}
        placeholder={t("comments.field")}
        aria-invalid={error !== ""}
        aria-describedby={error ? errorId : undefined}
        className="block w-full resize-y rounded-xl border bg-canvas px-3 py-2 text-base text-content outline-none placeholder:text-content-subtle focus:border-primary focus:ring-2"
      />
      {error && <p id={errorId} role="alert" className="mt-2 text-sm text-danger">{error}</p>}
      {value.trim() !== "" && (
        <>
          {!wasTold("comments") && <p className="mt-2 text-sm text-content-muted">{t("comments.public")}</p>}
          <button type="submit" disabled={busy} className="mt-2 rounded-lg border bg-surface px-3 py-2 text-sm font-medium text-content hover:border-primary disabled:opacity-50">
            {t(busy ? "comments.sending" : "comments.send")}
          </button>
        </>
      )}
    </form>
  );
}

/** Why a comment was not written, deleted or hidden, in words. */
function useFailure(): (err: unknown) => string {
  const { t } = useTranslation();
  return (err) => {
    const reason = reasonOf(err);
    return reason === "failed" ? t("comments.failed", { message: errorText(err) }) : t(`comments.${reason}`);
  };
}
