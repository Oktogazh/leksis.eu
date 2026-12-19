// Initialisation idempotente de la base `elo` : base, collections, arêtes, index, réglages, DID validés.
//   npm run db:init            (variables ARANGO_URL, ELO_ARANGO_DB=elo, ARANGO_USER, ARANGO_PASSWORD, ELO_DIDS_VALIDES)
import { initialiser, nomBaseElo } from "../db.js";

await initialiser(nomBaseElo());
console.log("base prête");
