import { aql } from "arangojs";
import {
  LEKSIS_COGNATE_COLLECTION,
  LEKSIS_ENTRY_COLLECTION,
  LEKSIS_LANGUAGE_COLLECTION,
  LEKSIS_PARADIGM_COLLECTION,
  LEKSIS_RELATION_COLLECTION,
  LEKSIS_SOURCE_COLLECTION,
} from "@leksis/types";
import { CONTRIBUTION_COLLECTIONS, ingestContributionEvent } from "../contributions/ingest";
import { db } from "../db";
import { accountEvent } from "../leaderboards/members";
import { ingestCognate, ingestCognateDelete } from "./ingest-cognate";
import { ingestEntry, ingestEntryDelete } from "./ingest-entry";
import { ingestLanguage, ingestLanguageDelete } from "./ingest-language";
import { ingestParadigm, ingestParadigmDelete } from "./ingest-paradigm";
import { ingestRelation, ingestRelationDelete } from "./ingest-relation";
import { ingestSource, ingestSourceDelete } from "./ingest-source";
import { loadSpellings } from "../languages-spelling";
import { logError } from "../log";

// Jetstream consumer (ADR-0003): the AppView indexes eu.leksis.* records from
// Bluesky's JSON firehose instead of raw com.atproto.sync.subscribeRepos —
// server-side collection filtering keeps bandwidth negligible on one VPS.
// Runs inside the api process; a consumer failure must never take down HTTP,
// so every path here logs and retries rather than throwing.

// Public Jetstream instances are Bluesky-operated shared infrastructure and
// individually flaky under load. Observed 2026-07-12: one instance flapped for
// ~3h — connecting then dropping every 1-3s while replaying a ~1-day backlog —
// which stalled indexing of a single language record for over three hours. So
// the consumer keeps the list of public instances and rotates to the next one
// on every reconnect: a bad instance is routed around in ~1s instead of being
// hammered. Override with JETSTREAM_URLS (comma-separated) or JETSTREAM_URL.
const DEFAULT_JETSTREAM_URLS = [
  "wss://jetstream1.us-east.bsky.network/subscribe",
  "wss://jetstream2.us-east.bsky.network/subscribe",
  "wss://jetstream1.us-west.bsky.network/subscribe",
  "wss://jetstream2.us-west.bsky.network/subscribe",
];

const JETSTREAM_URLS = (
  process.env.JETSTREAM_URLS ??
  process.env.JETSTREAM_URL ??
  DEFAULT_JETSTREAM_URLS.join(",")
)
  .split(",")
  .map((u) => u.trim())
  .filter(Boolean);

if (JETSTREAM_URLS.length === 0) {
  throw new Error("jetstream: no relay URL configured (JETSTREAM_URLS/JETSTREAM_URL)");
}

// Widened per loop.
const WANTED_COLLECTIONS = [
  LEKSIS_LANGUAGE_COLLECTION,
  LEKSIS_ENTRY_COLLECTION,
  LEKSIS_RELATION_COLLECTION,
  LEKSIS_COGNATE_COLLECTION,
  LEKSIS_SOURCE_COLLECTION,
  LEKSIS_PARADIGM_COLLECTION,
  ...CONTRIBUTION_COLLECTIONS,
];

const CURSOR_KEY = "jetstream";
const CURSOR_SAVE_INTERVAL_MS = 10_000;
const BACKOFF_BASE_MS = 1_000;
const BACKOFF_CAP_MS = 60_000;

/** Shape of the Jetstream events we consume (subset). */
interface JetstreamCommitEvent {
  did: string;
  time_us: number;
  kind: "commit" | "identity" | "account";
  /** Of any account of the network, whatever collections are asked for. */
  account?: { active: boolean; status?: string };
  commit?: {
    operation: "create" | "update" | "delete";
    collection: string;
    rkey: string;
    record?: unknown;
    cid?: string;
  };
}

async function loadCursor(): Promise<number | null> {
  const cursor = await db.query<number>(aql`
    FOR s IN firehoseState FILTER s._key == ${CURSOR_KEY} RETURN s.cursor
  `);
  return (await cursor.next()) ?? null;
}

async function saveCursor(timeUs: number): Promise<void> {
  await db.query(aql`
    UPSERT { _key: ${CURSOR_KEY} }
      INSERT { _key: ${CURSOR_KEY}, cursor: ${timeUs}, updatedAt: DATE_ISO8601(DATE_NOW()) }
      UPDATE { cursor: ${timeUs}, updatedAt: DATE_ISO8601(DATE_NOW()) }
      IN firehoseState
  `);
}

async function handleEvent(event: JetstreamCommitEvent): Promise<void> {
  if (event.kind === "account" && event.account) return accountEvent(db, event.did, event.account);
  if (event.kind !== "commit" || !event.commit) return;
  const { operation, collection, rkey, record, cid } = event.commit;

  const recordURI = `at://${event.did}/${collection}/${rkey}`;
  if (collection === LEKSIS_LANGUAGE_COLLECTION) {
    if (operation === "delete") {
      await ingestLanguageDelete(recordURI);
    } else {
      await ingestLanguage(event.did, recordURI, cid ?? "", record);
    }
  } else if (collection === LEKSIS_ENTRY_COLLECTION) {
    if (operation === "delete") {
      await ingestEntryDelete(recordURI);
    } else {
      await ingestEntry(event.did, recordURI, cid ?? "", record);
    }
  } else if (collection === LEKSIS_RELATION_COLLECTION) {
    if (operation === "delete") {
      await ingestRelationDelete(recordURI);
    } else {
      await ingestRelation(event.did, recordURI, cid ?? "", record);
    }
  } else if (collection === LEKSIS_COGNATE_COLLECTION) {
    if (operation === "delete") {
      await ingestCognateDelete(recordURI);
    } else {
      await ingestCognate(event.did, recordURI, cid ?? "", record);
    }
  } else if (collection === LEKSIS_SOURCE_COLLECTION) {
    if (operation === "delete") {
      await ingestSourceDelete(recordURI);
    } else {
      await ingestSource(event.did, recordURI, cid ?? "", record);
    }
  } else if (collection === LEKSIS_PARADIGM_COLLECTION) {
    if (operation === "delete") {
      await ingestParadigmDelete(recordURI);
    } else {
      await ingestParadigm(event.did, recordURI, cid ?? "", record);
    }
  } else if (CONTRIBUTION_COLLECTIONS.includes(collection)) {
    await ingestContributionEvent(db, {
      did: event.did, uri: recordURI, cid: cid ?? "", at: event.time_us / 1000,
      ...(operation === "delete" ? {} : { record: record ?? null }),
    });
  }
}

/**
 * Start the Jetstream consumer: resume from the persisted cursor, process
 * events sequentially, save the cursor periodically, reconnect forever with
 * capped exponential backoff + jitter. Replay overlap after a reconnect is
 * harmless — ingestion is idempotent.
 */
export async function startJetstream(): Promise<void> {
  let cursor: number | null = null;
  // Starting from now would skip all that was written while the API was stopped.
  for (;;) {
    try {
      // Before the first record, which may change one.
      await loadSpellings(db);
      cursor = await loadCursor();
      break;
    } catch (err) {
      // 1203: a database db:init never saw has no place reached yet.
      if ((err as { errorNum?: number }).errorNum === 1203) break;
      logError("jetstream: could not load cursor, trying again in 5 s", err);
      await new Promise((r) => setTimeout(r, 5_000));
    }
  }

  let attempt = 0;
  let relayIndex = 0;
  let queue: Promise<void> = Promise.resolve();

  const connect = () => {
    const base = JETSTREAM_URLS[relayIndex]!;
    const params = new URLSearchParams();
    for (const c of WANTED_COLLECTIONS) params.append("wantedCollections", c);
    if (cursor !== null) params.set("cursor", String(cursor));
    const url = `${base}?${params.toString()}`;

    const ws = new WebSocket(url);
    let saveTimer: ReturnType<typeof setInterval> | undefined;

    ws.addEventListener("open", () => {
      attempt = 0;
      console.log(
        `jetstream: connected to ${new URL(base).host} (${cursor !== null ? `cursor ${cursor}` : "live tail"})`,
      );
      saveTimer = setInterval(() => {
        if (cursor !== null) {
          saveCursor(cursor).catch((err) =>
            logError("jetstream: cursor save failed", err),
          );
        }
      }, CURSOR_SAVE_INTERVAL_MS);
    });

    ws.addEventListener("message", (msg) => {
      let event: JetstreamCommitEvent;
      try {
        event = JSON.parse(String(msg.data)) as JetstreamCommitEvent;
      } catch {
        return;
      }
      // Sequential processing: each event waits for the previous one, so
      // same-tag versions are archived in arrival order.
      queue = queue
        .then(() => handleEvent(event))
        .catch((err) => logError("jetstream: event handling failed", err))
        .then(() => {
          if (typeof event.time_us === "number") cursor = event.time_us;
        });
    });

    // Node's native WebSocket fires only "error" (no "close") when the
    // connection itself fails, so both events lead here; the flag keeps
    // one reconnect per socket.
    let reconnectScheduled = false;
    const scheduleReconnect = () => {
      if (reconnectScheduled) return;
      reconnectScheduled = true;
      if (saveTimer !== undefined) clearInterval(saveTimer);
      attempt += 1;
      // Rotate to the next instance so a single flaky one can't stall
      // indexing; backoff still grows while every instance keeps failing.
      relayIndex = (relayIndex + 1) % JETSTREAM_URLS.length;
      const backoff = Math.min(BACKOFF_CAP_MS, BACKOFF_BASE_MS * 2 ** (attempt - 1));
      const delay = backoff / 2 + Math.random() * (backoff / 2);
      console.warn(
        `jetstream: disconnected, trying ${new URL(JETSTREAM_URLS[relayIndex]!).host} in ${Math.round(delay)}ms`,
      );
      setTimeout(connect, delay);
    };

    ws.addEventListener("close", scheduleReconnect);
    ws.addEventListener("error", (event) => {
      const message = (event as { message?: string }).message ?? event.type;
      console.error("jetstream: socket error:", message);
      scheduleReconnect();
    });
  };

  connect();
}
