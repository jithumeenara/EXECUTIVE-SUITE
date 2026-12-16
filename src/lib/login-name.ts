// Staff without an email sign in with a user name ("rahim"). It is stored as an internal address
// (rahim@staff.invalid: ".invalid" never receives mail), so it goes through the same sign-in path,
// lockout and rate limits as every other account.

export const STAFF_LOGIN_DOMAIN = "staff.invalid";

/** 3 to 30 characters: small letters, digits, dot, dash, underscore; starts with a letter or digit. */
export const USER_NAME = /^[a-z0-9][a-z0-9._-]{2,29}$/;

/** What was typed on the sign-in page → the account's address. */
export function toLoginEmail(typed: string): string {
  const v = typed.trim().toLowerCase();
  return v === "" || v.includes("@") ? v : `${v}@${STAFF_LOGIN_DOMAIN}`;
}

export const isUserNameLogin = (email: string) => email.toLowerCase().endsWith(`@${STAFF_LOGIN_DOMAIN}`);

/** How an account's login is shown: the user name, or the email. */
export const loginLabel = (email: string) => (isUserNameLogin(email) ? email.slice(0, -(STAFF_LOGIN_DOMAIN.length + 1)) : email);
