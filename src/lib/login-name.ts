// Sign-in names (Better Auth username plugin). Pure.
// Logins sign in with a user name; the email Better Auth needs is made from it and never shown or
// mailed: "<name>@office.invalid" (.invalid can never be a real address).

export const LOGIN_DOMAIN = "office.invalid";
/** 3 to 30 of a–z, 0–9, dot and underscore (the username plugin's own rule, lower case). */
export const USERNAME_RE = /^[a-z0-9._]{3,30}$/;

export const cleanUsername = (value: unknown) => (typeof value === "string" ? value.trim().toLowerCase().slice(0, 60) : "");
export const loginEmail = (username: string) => `${username}@${LOGIN_DOMAIN}`;

export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;
