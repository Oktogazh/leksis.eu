import { aql, type Database } from "arangojs";
import { declareSpelling, type Spelling } from "@leksis/types";

/** Follow what the current language records say of their spelling (ADR-0037). The firehose keeps it up to date from there. */
export async function loadSpellings(db: Database): Promise<void> {
  if (!(await db.collection("languages").exists())) return;
  const rows = await db.query<{ tag: string; spelling: Spelling }>(aql`
    FOR l IN languages
      FILTER l.current == true AND l.spelling != null
      RETURN { tag: l.tag, spelling: l.spelling }`);
  for (const { tag, spelling } of await rows.all()) declareSpelling(tag, spelling);
}
