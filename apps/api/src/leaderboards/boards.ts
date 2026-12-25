// The six lists (ADR-0030), worked out from what the database already keeps: the log of the exercises, the levels,
// and the sentences and votes received. Nothing is stored for them.
//
// Who is listed, and which languages they hide, is read for every answer. Only the figures are kept a while, by
// account, so that hiding a language or deleting one's data takes effect at once (ADR-0032) and a list opened by a whole class is counted once.
//
// Places are counted among those listed. Nobody else leaves a gap, a total or a tie in them.

import { aql, type Database } from "arangojs";
import {
  LEADERBOARD, LEADERBOARDS, EXERCISE_BOARDS, LEKSIS_SEGMENT_COLLECTION, LEKSIS_VOTE_COLLECTION, periodStart, VOTES,
  type Leaderboard, type LeaderboardFigure, type LeaderboardPeriod, type LeaderboardResponse, type LeaderboardRow, type OwnPlace, type OwnPlacesResponse,
} from "@leksis/types";
import { hiddenByAccount, notInUse } from "../learning/linked";

/** Somebody as the lists count them. */
interface Person {
  /** Null: a browser without an account. */
  did: string | null;
  sessions: string[];
  /** Languages hidden on a device linked to their account in any way (`hiddenByAccount`): listed nowhere. */
  hidden: string[];
}

/** What one person did in one language since the period began. */
interface Figures {
  exercises: number;
  /** Null as long as exercises have not settled it (the rule of the votes, ADR-0027). */
  level: number | null;
  gain: number;
  translations: number;
  votes: number;
}
type Stats = Record<string, Figures>;

type Counted = Partial<Figures> & { who: number; language: string };

/** One entry per person, in the same order. */
async function count(db: Database, people: Person[], from: Date | null): Promise<Stats[]> {
  if (!people.length) return [];
  const rows = async (q: ReturnType<typeof aql>) => (await (await db.query(q)).all()) as Counted[];
  const by = people.map(({ did, sessions }, who) => ({ who, did, sessions }));
  // Rounds that stand, as in the history of one's level. What moves a level otherwise (progress taken up from another
  // device, a level that starts again) is no gain: the least of the sum of the rounds and of the whole way.
  const played = await rows(aql`
    FOR p IN ${by}
      FOR s IN p.sessions
        FOR a IN attempts
          FILTER a.learner == s AND a.receivedAt >= ${from?.toISOString() ?? ""}
          FILTER a.score != null AND (a.contested == null OR a.contested.stands == true)
          COLLECT who = p.who, language = a.language
            AGGREGATE exercises = SUM(1), moved = SUM(a.learnerAfter.r - a.learnerBefore.r),
              first = MIN([a.receivedAt, a.learnerBefore.r]), last = MAX([a.receivedAt, a.learnerAfter.r])
          RETURN { who, language, exercises, gain: ROUND(MIN([moved, last[1] - first[1]])) }`);
  const levels = await rows(aql`
    FOR p IN ${by}
      LET settled = (
        FOR s IN p.sessions
          LET languages = DOCUMENT("learners", s).languages
          FOR language IN ATTRIBUTES(languages || {})
            LET st = languages[language]
            FILTER st.plays > 0 AND st.lastPlayedAt != null AND !(st.unconfirmed > 0) AND st.rating.rd <= ${VOTES.settledRd}
            RETURN { language, at: st.lastPlayedAt, level: ROUND(st.rating.r) })
      FOR x IN settled
        COLLECT who = p.who, language = x.language AGGREGATE last = MAX([x.at, x.level])
        RETURN { who, language, level: last[1] }`);
  // A sentence once, however often its text was corrected, and only while it has not been voted below 0.
  const written = await rows(aql`
    FOR p IN ${by}
      FILTER p.did != null
      FOR c IN contributions
        FILTER c.did == p.did AND c.at >= ${from?.getTime() ?? 0} AND c.sentence != null AND c.record.$type == ${LEKSIS_SEGMENT_COLLECTION}
        LET corpus = DOCUMENT("corpora", c.record.renders.corpus)
        FILTER corpus != null AND DOCUMENT("plugins", corpus.plugin).visibility != "private"
        LET v = FIRST(FOR x IN DOCUMENT("sentenceVersions", c.sentence).versions || [] FILTER x.text == c.record.text RETURN x)
        // Sending again the text of somebody else is not a translation.
        FILTER v.authors[0] == p.did AND v.score >= 0
        COLLECT who = p.who, language = c.language, sentence = c.sentence
        COLLECT w = who, l = language WITH COUNT INTO translations
        RETURN { who: w, language: l, translations }`);
  const voted = await rows(aql`
    FOR p IN ${by}
      FILTER p.did != null
      FOR c IN contributions
        FILTER c.did == p.did AND c.at >= ${from?.getTime() ?? 0} AND c.sentence != null AND c.record.$type == ${LEKSIS_VOTE_COLLECTION}
        LET corpus = DOCUMENT("corpora", c.record.renders.corpus)
        FILTER corpus != null AND DOCUMENT("plugins", corpus.plugin).visibility != "private"
        LET text = c.record.text || c.record.preferred
        LET s = DOCUMENT("sentenceVersions", c.sentence)
        FILTER s.refused[c._key] == null
        LET v = FIRST(FOR x IN s.versions || [] FILTER x.text == text RETURN x)
        // Writing a text is already a vote for it.
        FILTER v != null AND p.did NOT IN v.authors
        COLLECT who = p.who, language = c.language, sentence = c.sentence, of = text
        COLLECT w = who, l = language WITH COUNT INTO votes
        RETURN { who: w, language: l, votes }`);
  const stats = people.map((): Stats => ({}));
  for (const { who, language, ...figures } of [...played, ...levels, ...written, ...voted])
    Object.assign((stats[who]![language] ??= { exercises: 0, level: null, gain: 0, translations: 0, votes: 0 }), figures);
  return stats;
}

/** What one list says of somebody, or why it says nothing. `language` null: all of them. */
function figure(list: Leaderboard, stats: Stats, language: string | null, hidden: readonly string[]): LeaderboardFigure | Extract<OwnPlace, { rank: null }> {
  const all = Object.entries(stats).filter(([l]) => (language === null ? !hidden.includes(l) : l === language));
  if (list === "translations" || list === "votes" || list === "exercises") {
    const value = all.reduce((sum, [, f]) => sum + f[list], 0);
    return value ? { value, exercises: list === "exercises" ? value : null, language } : { rank: null, why: "none", exercises: 0 };
  }
  // One level per language: with several, the list holds the best one.
  const played = all.filter(([, f]) => f.exercises > 0);
  const best = (from: typeof played, value: (f: Figures) => number) => from.sort(([a, x], [b, y]) => value(y) - value(x) || a.localeCompare(b))[0];
  const most = best([...played], (f) => f.exercises);
  if (!most) return { rank: null, why: "none", exercises: 0 };
  const none = (why: "unsettled" | "few" | "no-gain") => ({ rank: null, why, exercises: most[1].exercises }) as const;
  if (list === "progress") {
    const enough = played.filter(([, f]) => f.exercises >= LEADERBOARD.progressExercises);
    if (!enough.length) return none("few");
    const [l, f] = best(enough, (x) => x.gain)!;
    return f.gain > 0 ? { value: f.gain, exercises: f.exercises, language: l } : none("no-gain");
  }
  const settled = best(played.filter(([, f]) => f.level !== null), (f) => f.level!);
  return settled ? { value: settled[1].level!, exercises: settled[1].exercises, language: settled[0] } : none("unsettled");
}

/** The figures are counted again after this long, or twenty times what counting took. */
const KEEP_MS = 60_000;

/** One's figures are those of these sessions: one more, and they are counted again. */
const keyOf = ({ did, sessions }: Person): string => [did, ...sessions].join(" ");

interface Kept {
  from: number | null;
  until: number;
  /** By `keyOf`. */
  stats: Map<string, Stats>;
}

export class Boards {
  private kept = new Map<LeaderboardPeriod, Promise<Kept>>();
  constructor(
    private db: Database,
    private now: () => Date = () => new Date(),
  ) {}

  /** Every account in use with a session linked to it, as they are at this moment. */
  private async members(): Promise<(Person & { did: string })[]> {
    const linked = (await (await this.db.query(aql`
      FOR l IN learners FILTER l.did != null
        COLLECT did = l.did INTO sessions = l._key
        RETURN { did, sessions: SORTED(sessions) }`)).all()) as { did: string; sessions: string[] }[];
    const away = await notInUse(this.db, linked.map((m) => m.did));
    const members = linked.filter((m) => !away.has(m.did));
    const hidden = await hiddenByAccount(this.db, members.map((m) => m.did));
    return members.map((m) => ({ ...m, hidden: hidden.get(m.did) ?? [] }));
  }

  /** One count at a time for a period. The accounts it did not hold yet, or not with these sessions, are added to it. */
  private async stats(period: LeaderboardPeriod, members: (Person & { did: string })[]): Promise<Map<string, Stats>> {
    const next = (this.kept.get(period) ?? Promise.resolve(null)).catch(() => null).then(async (old): Promise<Kept> => {
      const from = periodStart(period, this.now());
      const began = Date.now();
      const fresh = old && old.until > began && old.from === (from?.getTime() ?? null);
      const missing = fresh ? members.filter((m) => !old.stats.has(keyOf(m))) : members;
      if (fresh && !missing.length) return old;
      const counted = await count(this.db, missing, from);
      const stats = new Map([...(fresh ? old.stats : []), ...missing.map((m, i) => [keyOf(m), counted[i]!] as const)]);
      return { from: from?.getTime() ?? null, stats, until: fresh ? old.until : Date.now() + Math.max(KEEP_MS, 20 * (Date.now() - began)) };
    });
    this.kept.set(period, next);
    return (await next).stats;
  }

  private rows(list: Leaderboard, language: string | null, members: (Person & { did: string })[], stats: Map<string, Stats>): LeaderboardRow[] {
    const found = members.flatMap((m) => {
      if (language !== null && m.hidden.includes(language)) return [];
      const f = figure(list, stats.get(keyOf(m)) ?? {}, language, m.hidden);
      return "value" in f ? [{ ...f, did: m.did }] : [];
    });
    found.sort((a, b) => b.value - a.value || (a.did < b.did ? -1 : 1));
    let rank = 0;
    return found.map((f, i) => ({ ...f, rank: (rank = i && f.value === found[i - 1]!.value ? rank : i + 1) }));
  }

  async list(list: Leaderboard, period: LeaderboardPeriod, language: string | null): Promise<LeaderboardResponse> {
    const members = await this.members();
    const rows = this.rows(list, language, members, await this.stats(period, members));
    return { list, period, language, from: periodStart(period, this.now())?.toISOString() ?? null, rows: rows.slice(0, LEADERBOARD.rows) };
  }

  /**
   * One's own places, for oneself alone. `did`: the verified account; `learner`: the session one plays with. Somebody
   * who is not listed has the place they would have.
   */
  async own(did: string | null, learner: string | null, listed: boolean, period: LeaderboardPeriod, language: string | null): Promise<OwnPlacesResponse> {
    const members = await this.members();
    const stats = await this.stats(period, members);
    let me: Person | undefined = listed ? members.find((m) => m.did === did) : undefined;
    let mine = me && stats.get(keyOf(me));
    if (!me || !mine) {
      const [found] = (await (await this.db.query(aql`
        LET own = (FOR l IN learners FILTER l._key == ${learner} OR (${did} != null AND l.did == ${did}) RETURN { key: l._key, hidden: l.hidden })
        RETURN { sessions: own[*].key, hidden: UNIQUE(FLATTEN(own[*].hidden[*])) }`)).all()) as Omit<Person, "did">[];
      const linked = did === null ? [] : ((await hiddenByAccount(this.db, [did])).get(did) ?? []);
      me = { did, sessions: found!.sessions, hidden: [...found!.hidden, ...linked] };
      [mine] = await count(this.db, [me], periodStart(period, this.now()));
    }
    const { hidden } = me;
    const places = (did ? LEADERBOARDS : EXERCISE_BOARDS).map((list): [Leaderboard, OwnPlace] => {
      const f = figure(list, mine!, language, hidden);
      if (!("value" in f)) return [list, f];
      const above = this.rows(list, language, members, stats).filter((r) => r.did !== did && r.value > f.value).length;
      return [list, { ...f, rank: above + 1, ...(listed && language !== null && hidden.includes(language) && { hidden: true as const }) }];
    });
    return { listed: did ? listed : null, places: Object.fromEntries(places) };
  }
}
