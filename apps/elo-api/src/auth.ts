/**
 * Identité des comptes ATProto (palier 3) — derrière une interface, pour brancher l'OAuth ATProto plus tard
 * (comme Leksis) sans toucher au reste de l'API.
 *
 * Aujourd'hui : authentification SIMULÉE. Avec ELO_AUTH_SIMULEE=1, l'en-tête `X-Elo-Did: did:plc:…` suffit à se
 * présenter avec ce DID. À ne jamais activer en production : sans la variable, personne n'est authentifié et les
 * routes de l'atelier réservées aux DID validés répondent 401.
 */
import type { Context } from "hono";

export interface Identite {
  did: string;
}

export interface Authentificateur {
  /** Renvoie l'identité ATProto de la requête, ou null si elle n'en porte pas (ou une invalide). */
  identifier(c: Context): Promise<Identite | null>;
  readonly nom: string;
}

const DID = /^did:(plc:[a-z2-7]{24}|web:[a-zA-Z0-9.\-:%]+|plc:[a-zA-Z0-9]{3,64})$/;

export class AuthSimulee implements Authentificateur {
  readonly nom = "simulée (en-tête X-Elo-Did, développement seulement)";
  async identifier(c: Context): Promise<Identite | null> {
    const did = c.req.header("x-elo-did")?.trim();
    return did && DID.test(did) ? { did } : null;
  }
}

export class AuthAucune implements Authentificateur {
  readonly nom = "aucune (OAuth ATProto pas encore branché)";
  async identifier(): Promise<Identite | null> {
    return null;
  }
}

export function authDepuisEnv(): Authentificateur {
  return process.env.ELO_AUTH_SIMULEE === "1" ? new AuthSimulee() : new AuthAucune();
}
