// How the API logs an error: what was being done, the message and the database's error number. The error object
// itself is never printed: arangojs keeps the whole request in it.

/** What an error says, on one line. */
export function errorLine(err: unknown): string {
  const { message, errorNum } = (typeof err === "object" && err !== null ? err : { message: err }) as { message?: unknown; errorNum?: unknown };
  const said = typeof message === "string" && message ? message.replace(/\s+/g, " ").slice(0, 500) : "unknown error";
  return typeof errorNum === "number" ? `${said} (error ${errorNum})` : said;
}

export const logError = (what: string, err: unknown): void => console.error(`${what}: ${errorLine(err)}`);

/** An error nothing caught ends the process, as without this, but is logged like the others. */
export function endOnError(what: string): void {
  process.on("uncaughtException", (err) => {
    logError(what, err);
    process.exit(1);
  });
}
