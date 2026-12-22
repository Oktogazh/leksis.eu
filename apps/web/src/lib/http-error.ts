// What a call to the API can fail with. Apart from learn-client.ts, which only a browser can load.

/** Nothing answered. */
export class OfflineError extends Error {}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    /** What the server answered besides. */
    public body: unknown = null,
  ) {
    super(message);
  }
}
