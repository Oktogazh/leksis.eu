// Notifications on a device (ADR-0043). There is one: a lesson is waiting. What the message says stays on the device: the
// services that carry it are sent nothing but "wake up".

/** The hour, in the learner's own time zone, from which a waiting lesson is announced. */
export const LESSON_NOTICE_HOUR = 9;
/** A device where Leksis was not opened for this many days is left alone until it is opened again. */
export const NOTICE_QUIET_DAYS = 14;
/** Devices of one learner session: a browser gives a new address now and then. */
export const MAX_NOTICE_DEVICES = 5;

/** PUT and DELETE /learn/me/notifications: the address a browser gave for its messages. */
export interface NotificationDevice {
  endpoint: string;
  /** Such as `Europe/Paris`. */
  timeZone: string;
}

/** GET /learn/notifications/key: what a browser needs to accept messages from Leksis alone. */
export interface NotificationKeyResponse {
  /** An uncompressed P-256 point, base64url. */
  key: string;
}

/** The services browsers use to carry messages. The server writes to no other address. */
const SERVICES = [/^fcm\.googleapis\.com$/, /\.push\.apple\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];

export function isNoticeEndpoint(v: unknown): v is string {
  if (typeof v !== "string" || v.length > 1000) return false;
  try {
    const url = new URL(v);
    return url.protocol === "https:" && !url.port && !url.username && !url.password && SERVICES.some((s) => s.test(url.hostname));
  } catch {
    return false;
  }
}

export function isTimeZone(v: unknown): v is string {
  if (typeof v !== "string" || !v || v.length > 60) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: v });
    return true;
  } catch {
    return false;
  }
}
