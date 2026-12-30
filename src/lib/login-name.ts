// Sign-in names (Better Auth username plugin). Pure.
// Logins sign in with a mail ID (owner, 30 Dec 2026); nothing is mailed to it. Logins made before that have a
// plain name, which goes on working; the email Better Auth needs is then "<name>@office.invalid" (.invalid can
// never be a real address).

export const LOGIN_DOMAIN = "office.invalid";
/** A name from before: 3 to 30 of a–z, 0–9, dot and underscore (the username plugin's own rule, lower case). */
export const USERNAME_RE = /^[a-z0-9._]{3,30}$/;

export const MAIL_MAX = 100;
export const cleanUsername = (value: unknown) => (typeof value === "string" ? value.trim().toLowerCase().slice(0, MAIL_MAX) : "");
export const loginEmail = (username: string) => (username.includes("@") ? username : `${username}@${LOGIN_DOMAIN}`);

const MAIL_RE = /^[a-z0-9_](?:[a-z0-9._%+-]{0,62}[a-z0-9_+-])?@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
/** The usual slips behind the @: addresses nobody has. */
const SLIPS = new Set(["gmial.com", "gmai.com", "gamil.com", "gmal.com", "gmil.com", "gnail.com", "gmaill.com", "gmail.cm", "gmail.co", "gmail.om", "gmail.in", "yaho.com", "yahooo.com", "yhoo.com", "hotmial.com", "hotmai.com", "outlok.com", "outloook.com", "rediffmial.com"]);

/** What is wrong with a mail ID (cleaned with cleanUsername), or null. Its form only: nothing is sent. */
export function mailProblem(mail: string): "badMail" | "mailSlip" | null {
  if (mail.length > MAIL_MAX || mail.includes("..") || !MAIL_RE.test(mail) || mail.endsWith(".invalid")) return "badMail";
  const domain = mail.slice(mail.indexOf("@") + 1);
  return SLIPS.has(domain) || domain.endsWith(".con") ? "mailSlip" : null;
}
/** What the sign-in library may take: a mail ID, or a name from before. */
export const isLoginName = (v: string) => (v.includes("@") ? MAIL_RE.test(v.toLowerCase()) : USERNAME_RE.test(v.toLowerCase()));
/** For the history: enough to know which one, not the whole address. */
export const maskLogin = (v: string) => v.replace(/^(.{1,2})[^@]*@/, "$1…@");

export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;
