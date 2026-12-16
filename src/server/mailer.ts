import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import nodemailer from "nodemailer";
import { getSecret, getSetting } from "@/server/system-settings";

// Plain-text email for password resets and invitations.
// Uses the SMTP server set by the Global Administrator (Settings → System configuration → Email).
// Without one, development writes each message to .dev/mail/ (git-ignored) instead of sending it;
// production refuses, so nothing is silently lost.

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

async function smtpConfig() {
  const [host, port, user, from, pass] = await Promise.all([
    getSetting("smtp.host"),
    getSetting("smtp.port"),
    getSetting("smtp.user"),
    getSetting("smtp.from"),
    getSecret("smtp.password"),
  ]);
  return host && from ? { host, port: Number(port || 587), user, pass, from } : null;
}

/** True when email can really be delivered (SMTP set up). */
export async function emailConfigured(): Promise<boolean> {
  return (await smtpConfig()) !== null;
}

/** "sent" through SMTP, "outbox" when written to .dev/mail in development, "none" without a mailbox. */
export async function sendMail(mail: Mail): Promise<"sent" | "outbox" | "none"> {
  // Staff user names and deleted accounts have no mailbox (".invalid" never receives mail).
  if (mail.to.toLowerCase().endsWith(".invalid")) return "none";
  const cfg = await smtpConfig();
  if (cfg) {
    const transport = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.port === 465, // implicit TLS
      requireTLS: cfg.port !== 465, // otherwise STARTTLS is mandatory: never send in clear text
      tls: { minVersion: "TLSv1.2" },
      auth: cfg.user ? { user: cfg.user, pass: cfg.pass ?? "" } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
    await transport.sendMail({ from: cfg.from, to: mail.to, subject: mail.subject, text: mail.text });
    return "sent";
  }
  if (process.env.NODE_ENV === "production") throw new Error("Email (SMTP) is not set up.");
  const dir = join(process.cwd(), ".dev", "mail");
  await mkdir(dir, { recursive: true });
  const name = `${new Date().toISOString().replace(/[:.]/g, "-")}-${randomBytes(3).toString("hex")}.txt`;
  await writeFile(join(dir, name), `To: ${mail.to}\nSubject: ${mail.subject}\n\n${mail.text}\n`, "utf8");
  return "outbox";
}
