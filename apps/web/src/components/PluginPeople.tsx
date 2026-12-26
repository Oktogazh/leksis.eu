import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { PluginSummary } from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { setMaintainers } from "../lib/corpus-client";
import { errorText } from "../lib/data-texts";
import { userPath } from "../lib/routes";
import { useHandle } from "../lib/use-handle";
import { Link } from "./Link";

/** An account by its handle; by the end of its identifier as long as the handle is not known. */
export function Account({ did, link = false }: { did: string; link?: boolean }) {
  const name = useHandle(did);
  const shown = name ? `@${name}` : `…${did.slice(-6)}`;
  return link ? <Link href={userPath(did)} className="break-all text-primary hover:underline">{shown}</Link> : <span className="break-all">{shown}</span>;
}

/** Whose plugin it is, and who else edits it (ADR-0050). `link`: to their pages; not within another link. */
export function PluginPeople({ plugin, link = false }: { plugin: Pick<PluginSummary, "ownerDID" | "maintainers">; link?: boolean }) {
  const { t } = useTranslation();
  const others = plugin.maintainers ?? [];
  return (
    <>
      {t("pluginPeople.owner")} <Account did={plugin.ownerDID} link={link} />
      {link && others.length > 0 && (
        <>
          {" · "}
          {t("pluginPeople.others")}{" "}
          {others.map((did, i) => (
            <span key={did}>
              {i > 0 && ", "}
              <Account did={did} link />
            </span>
          ))}
        </>
      )}
    </>
  );
}

/** The accounts that may edit the sentences, a bot for instance. For the owner alone. */
export function Maintainers({ plugin, onChanged }: { plugin: PluginSummary; onChanged: (maintainers: string[]) => void }) {
  const { t } = useTranslation();
  const { agent } = useSession();
  const [asked, setAsked] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const now = plugin.maintainers ?? [];
  async function save(next: string[]) {
    if (!agent) return;
    setBusy(true);
    setError("");
    try {
      onChanged((await setMaintainers(agent, plugin.key, next)).maintainers);
      setAsked("");
    } catch (err) {
      setError(t("choosing.settleError", { message: errorText(err) }));
    } finally {
      setBusy(false);
    }
  }
  const add = (e: FormEvent) => {
    e.preventDefault();
    const account = asked.trim().replace(/^@/, "");
    if (account) void save([...now, account]);
  };
  return (
    <section aria-labelledby="maintainers" className="rounded-2xl border bg-surface p-4">
      <h2 id="maintainers" className="font-semibold text-content">{t("pluginPeople.title")}</h2>
      <p className="mt-1 text-sm text-content-muted">{t("pluginPeople.note")}</p>
      {now.length > 0 && (
        <ul className="mt-3 divide-y">
          {now.map((did) => (
            <li key={did} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <Account did={did} link />
              <button type="button" disabled={busy} onClick={() => void save(now.filter((x) => x !== did))} className="rounded-lg border px-3 py-1.5 text-content hover:border-primary disabled:opacity-50">{t("pluginPeople.remove")}</button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="mt-3 flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 basis-56 text-xs text-content-muted">
          {t("pluginPeople.account")}
          <input value={asked} onChange={(e) => setAsked(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="bot.example.com" className="mt-1 block w-full rounded-lg border bg-surface px-3 py-2 text-sm text-content outline-none placeholder:text-content-subtle focus:ring-2" />
        </label>
        <button type="submit" disabled={busy || !asked.trim()} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-fg hover:bg-primary-hover disabled:opacity-50">{t("pluginPeople.add")}</button>
      </form>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
    </section>
  );
}
