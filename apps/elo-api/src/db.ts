import { Database } from "arangojs";
import { CollectionType } from "arangojs/collection";
import { COLLECTIONS_ARETES, COLLECTIONS_DOCUMENTS, INDEX, REGLAGES_ATELIER_DEFAUT } from "./schema.js";

/**
 * Nom de la base de l'exercice. Variable propre (ELO_ARANGO_DB), pas ARANGO_DB : l'API du dictionnaire utilise
 * ARANGO_DB=leksis, et un .env partagé ne doit jamais faire écrire l'exercice dans la base du dictionnaire.
 */
export function nomBaseElo(): string {
  const nom = process.env.ELO_ARANGO_DB ?? "elo";
  if (nom === "leksis" || nom === "_system") throw new Error(`ELO_ARANGO_DB=${nom} refusé : la base de l'exercice est séparée`);
  return nom;
}

/** Connexion à la base `elo` (séparée de la base `leksis`, même serveur ArangoDB). */
export function connecter(nomBase = nomBaseElo()): Database {
  return new Database({
    url: process.env.ARANGO_URL ?? "http://127.0.0.1:8529",
    databaseName: nomBase,
    auth: { username: process.env.ARANGO_USER ?? "root", password: process.env.ARANGO_PASSWORD ?? "" },
  });
}

export async function pingDb(db: Database): Promise<boolean> {
  try {
    await db.version();
    return true;
  } catch {
    return false;
  }
}

/**
 * Initialisation idempotente : crée la base si besoin, les collections, les arêtes, les index et les réglages par défaut.
 * La relancer ne touche à rien de ce qui existe déjà.
 */
export async function initialiser(nomBase: string, journal: (m: string) => void = console.log): Promise<Database> {
  const systeme = new Database({
    url: process.env.ARANGO_URL ?? "http://127.0.0.1:8529",
    auth: { username: process.env.ARANGO_USER ?? "root", password: process.env.ARANGO_PASSWORD ?? "" },
  });
  if (nomBase === "leksis" || nomBase === "_system") throw new Error(`base « ${nomBase} » refusée : la base de l'exercice est séparée`);
  const bases = await systeme.listDatabases();
  if (!bases.includes(nomBase)) {
    await systeme.createDatabase(nomBase);
    journal(`base « ${nomBase} » créée`);
  }
  const db = systeme.database(nomBase);
  for (const nom of COLLECTIONS_DOCUMENTS) {
    const c = db.collection(nom);
    if (!(await c.exists())) {
      await c.create();
      journal(`collection « ${nom} » créée`);
    }
  }
  for (const nom of COLLECTIONS_ARETES) {
    const c = db.collection(nom);
    if (!(await c.exists())) {
      await c.create({ type: CollectionType.EDGE_COLLECTION });
      journal(`arêtes « ${nom} » créées`);
    }
  }
  for (const ix of INDEX) {
    await db.collection(ix.collection).ensureIndex({
      type: "persistent",
      name: ix.name,
      fields: ix.fields,
      unique: ix.unique ?? false,
      sparse: ix.sparse ?? false,
    });
  }
  journal(`${INDEX.length} index vérifiés`);
  // Les parties expirées des émissions (24 h) disparaissent seules.
  await db.collection("emissions").ensureIndex({ type: "ttl", name: "idx_ttl", fields: ["expire"], expireAfter: 0 });
  const reglages = db.collection("reglages");
  if (!(await reglages.documentExists("atelier"))) {
    await reglages.save(REGLAGES_ATELIER_DEFAUT);
    journal("réglages de l'atelier créés");
  }
  // DID validés passés par l'environnement (liste tenue par Alan) :
  //   ELO_DIDS_VALIDES="did:plc:aaa=admin=*,did:plc:bbb=locuteur=br+uk"   (rôle et langues facultatifs)
  for (const item of (process.env.ELO_DIDS_VALIDES ?? "").split(",").map((s) => s.trim()).filter(Boolean)) {
    const [did = "", role = "locuteur", langues = "*"] = item.split("=");
    await db.query(
      `UPSERT { did: @did } INSERT { did: @did, role: @role, langues: @langues, ajoute: DATE_ISO8601(DATE_NOW()) }
       UPDATE { role: @role, langues: @langues } IN contributeurs`,
      { did, role, langues: langues === "*" ? ["*"] : langues.split("+") },
    );
    journal(`contributeur validé : ${did} (${role})`);
  }
  return db;
}
