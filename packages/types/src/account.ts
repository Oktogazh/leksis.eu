// How the browser proves to the API which account it acts for (ADR-0025): AT Protocol service
// auth. The account's own PDS signs a token for one audience and one method
// (`com.atproto.server.getServiceAuth`), and the API checks it against the account's DID document.

/** The audience of every token meant for the Leksis API. */
export const LEKSIS_SERVICE_DID = "did:web:leksis.eu";

/** The method a token is asked for: one per route, so that a token for one opens no other. */
export const ACCOUNT_METHODS = {
  /** GET /courses/:plugin/lessons/:lesson, for the owner of a private plugin. */
  getLesson: "eu.leksis.course.getLesson",
} as const;
export type AccountMethod = (typeof ACCOUNT_METHODS)[keyof typeof ACCOUNT_METHODS];
