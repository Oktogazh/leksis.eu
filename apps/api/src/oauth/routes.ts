// What a browser needs from us to log in as Leksis (ADR-0036): the public key, and a signed statement, good for one
// minute, for one account's server and for the one browser that asked. The sessions themselves never come here.

import { randomUUID } from "node:crypto";
import { Hono } from "hono";
import { EmbeddedJWK, SignJWT, calculateJwkThumbprint, jwtVerify } from "jose";
import { CLIENT_ASSERTION_PATH, type ClientAssertionResponse } from "@leksis/types";
import { logError } from "../log";
import type { SigningKey } from "./key";

const SITE = "https://leksis.eu";
export const CLIENT_ID = `${SITE}/client-metadata.json`;
/** A phone's clock may be off by a few minutes. */
const PROOF_AGE_S = 300;

/** The browser's key, from the proof that it holds it (RFC 9449). Throws when the proof is not one. */
async function browserKey(proof: string): Promise<string> {
  const { payload, protectedHeader } = await jwtVerify(proof, EmbeddedJWK, { typ: "dpop+jwt" });
  if (payload.htm !== "POST" || payload.htu !== SITE + CLIENT_ASSERTION_PATH) throw new Error("made for something else");
  if (typeof payload.iat !== "number" || Math.abs(Date.now() / 1000 - payload.iat) > PROOF_AGE_S) throw new Error("too old");
  return calculateJwkThumbprint(protectedHeader.jwk!);
}

/** An account's server as it names itself: https, and nothing after the host. */
function serverName(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 300) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.origin === value ? value : null;
  } catch {
    return null;
  }
}

export function oauthRoutes(key: { get(): Promise<SigningKey> }): Hono {
  const app = new Hono();

  app.get("/jwks.json", async (c) => {
    try {
      const { jwk } = await key.get();
      c.header("Cache-Control", "public, max-age=600");
      return c.json({ keys: [jwk] });
    } catch (err) {
      logError("GET /oauth/jwks.json failed", err);
      return c.json({ error: "unavailable" }, 503);
    }
  });

  app.post("/client-assertion", async (c) => {
    c.header("Cache-Control", "no-store");
    const aud = serverName(((await c.req.json().catch(() => null)) as { aud?: unknown } | null)?.aud);
    if (!aud) return c.json({ error: "aud must be the address of an account's server" }, 400);
    let jkt: string;
    try {
      jkt = await browserKey(c.req.header("DPoP") ?? "");
    } catch {
      return c.json({ error: "a valid DPoP proof is required" }, 401);
    }
    try {
      const { kid, sign } = await key.get();
      const client_assertion = await new SignJWT({ cnf: { jkt } })
        .setProtectedHeader({ alg: "ES256", kid })
        .setIssuer(CLIENT_ID).setSubject(CLIENT_ID).setAudience(aud).setJti(randomUUID()).setIssuedAt().setExpirationTime("1m")
        .sign(sign);
      const body: ClientAssertionResponse = { client_id: CLIENT_ID, client_assertion };
      return c.json(body);
    } catch (err) {
      logError("POST /oauth/client-assertion failed", err);
      return c.json({ error: "unavailable" }, 503);
    }
  });
  return app;
}
