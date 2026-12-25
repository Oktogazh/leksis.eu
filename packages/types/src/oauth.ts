// The key Leksis logs in with (ADR-0036): the API holds it, and signs for the browser.

/** The name of the key. Accounts' servers tie each session to it: a new key needs a new name, and ends the sessions of the old one. */
export const LOGIN_KEY_ID = "leksis-1";
/** From the root of the site. */
export const CLIENT_ASSERTION_PATH = "/api/oauth/client-assertion";

export interface ClientAssertionResponse {
  client_id: string;
  client_assertion: string;
}
