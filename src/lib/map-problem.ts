// Why Google did not draw the map, from the name it gives. Pure.
// https://developers.google.com/maps/documentation/javascript/error-messages (read 26 Dec 2026)

export type GoogleWhy = "referer" | "api" | "billing" | "key" | "over" | "net" | "other";

const NAMES: Record<string, GoogleWhy> = {
  RefererNotAllowedMapError: "referer",
  ApiNotActivatedMapError: "api",
  ApiTargetBlockedMapError: "api",
  BillingNotEnabledMapError: "billing",
  InvalidKeyMapError: "key",
  ExpiredKeyMapError: "key",
  DeletedApiProjectMapError: "key",
  ProjectDeniedMapError: "key",
  MissingKeyMapError: "key",
  OverQuotaMapError: "over",
  net: "net",
  slow: "net",
};

export const googleWhy = (name: unknown): GoogleWhy => (typeof name === "string" && Object.hasOwn(NAMES, name) ? NAMES[name] : "other");
/** What the check of a key can say. "ok" is the tick; the rest say what to do. */
export type KeyState = "ok" | "none" | "off" | "limit" | ServerWhy;
export type ServerWhy = "wrong" | "api" | "billing" | "address" | "over" | "net" | "other";

/** Why Google refused the server's key, from the body of its answer (google.api.ErrorReason). */
export function serverWhy(status: number, body: string): ServerWhy {
  if (/API_KEY_(IP_ADDRESS|HTTP_REFERRER|ANDROID_APP|IOS_APP)_BLOCKED/.test(body)) return "address";
  if (/SERVICE_DISABLED|API_KEY_SERVICE_BLOCKED/.test(body)) return "api";
  if (/BILLING/.test(body)) return "billing";
  if (/API_KEY_INVALID|API key not valid|API key expired|CONSUMER_INVALID/.test(body)) return "wrong";
  if (status === 429) return "over";
  return status >= 500 ? "net" : "other";
}

/** Google's own name, only when it looks like one: it is shown as it is. */
export const googleName = (name: unknown): string => (typeof name === "string" && /^\w{3,60}Error$/.test(name) ? name : "");
