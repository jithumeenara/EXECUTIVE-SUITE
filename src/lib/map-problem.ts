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
/** Google's own name, only when it looks like one: it is shown as it is. */
export const googleName = (name: unknown): string => (typeof name === "string" && /^\w{3,60}Error$/.test(name) ? name : "");
