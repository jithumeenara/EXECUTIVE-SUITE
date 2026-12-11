import { z } from "zod";
import { parseDateKey, parseISTDateTime } from "@/lib/time";

/** What every form Server Action returns to useActionState. */
export interface FormState {
  ok?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: Record<string, string>;
  /** Extra values for the form to show once (e.g. a one-time invitation link). */
  data?: Record<string, string>;
}

export const initialFormState: FormState = {};

/** FormData → plain object (last value wins; empty strings kept so Zod can decide). */
export function formObject(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === "string" && !key.startsWith("$ACTION")) out[key] = value;
  }
  return out;
}

export function zodErrors(error: z.ZodError): FormState {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return { error: "Please correct the highlighted fields.", fieldErrors };
}

/** Turns a thrown error into a safe message (no stack traces or SQL reach the browser). */
export function errorState(err: unknown): FormState {
  if (err && typeof err === "object" && "name" in err && ["AuthorizationError", "SecretKeyError", "UploadRejected"].includes((err as Error).name)) {
    return { error: (err as Error).message };
  }
  if (err && typeof err === "object" && "digest" in err) throw err; // let redirect()/notFound() through
  console.error(err);
  return { error: "Something went wrong. Please try again." };
}

// ── Reusable field schemas ──────────────────────────────────

export const text = (max = 200) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters.`);

export const requiredText = (label: string, max = 200) => text(max).min(1, `${label} is required.`);

/** Optional text: missing or "" → null (fields hidden by the form are simply not sent). */
export const optionalText = (max = 500) =>
  z
    .string()
    .optional()
    .transform((v) => (v ?? "").trim())
    .pipe(z.string().max(max, `Use at most ${max} characters.`))
    .transform((v) => (v === "" ? null : v));

export const optionalUuid = z
  .string()
  .optional()
  .transform((v) => ((v ?? "").trim() === "" ? null : (v ?? "").trim()))
  .pipe(z.uuid("Choose a valid option.").nullable());

export const uuid = z.uuid("Choose a valid option.");

export const istDateTime = (label: string) =>
  z.string().transform((v, ctx) => {
    const d = parseISTDateTime(v);
    if (!d) {
      ctx.addIssue({ code: "custom", message: `${label}: enter a valid date and time.` });
      return z.NEVER;
    }
    return d;
  });

export const optionalIstDateTime = (label: string) =>
  z
    .string()
    .optional()
    .transform((v, ctx) => {
    if (!v || v.trim() === "") return null;
    const d = parseISTDateTime(v);
    if (!d) {
      ctx.addIssue({ code: "custom", message: `${label}: enter a valid date and time.` });
      return z.NEVER;
    }
    return d;
  });

export const dateOnly = (label: string) =>
  z.string().transform((v, ctx) => {
    const d = parseDateKey(v);
    if (!d) {
      ctx.addIssue({ code: "custom", message: `${label}: enter a valid date.` });
      return z.NEVER;
    }
    return d;
  });

/** Optional calendar date "YYYY-MM-DD": missing or "" → null. */
export const optionalDate = (label: string) =>
  z
    .string()
    .optional()
    .transform((v, ctx) => {
      const t = (v ?? "").trim();
      if (t === "") return null;
      const d = parseDateKey(t);
      if (!d) {
        ctx.addIssue({ code: "custom", message: `${label}: enter a valid date.` });
        return z.NEVER;
      }
      return d;
    });

/** "1,250.50" rupees → 125050 paise */
export const rupees = (label: string) =>
  z.string().transform((v, ctx) => {
    const clean = v.replace(/[,\s₹]/g, "");
    if (!/^\d{1,9}(\.\d{1,2})?$/.test(clean) || Number(clean) <= 0) {
      ctx.addIssue({ code: "custom", message: `${label}: enter an amount in rupees, e.g. 1250 or 1250.50.` });
      return z.NEVER;
    }
    return Math.round(Number(clean) * 100);
  });

export const phone = z
  .string()
  .optional()
  .transform((v) => ((v ?? "").trim() === "" ? null : (v ?? "").trim()))
  // Digits, spaces and dashes, an optional leading "+", and 6 to 15 digits (no other characters, no line breaks).
  .pipe(
    z
      .string()
      .regex(/^\+?[\d -]{6,20}$/, "Enter a valid phone number.")
      .refine((v) => /^\d{6,15}$/.test(v.replace(/\D/g, "")), "Enter a valid phone number.")
      .nullable(),
  );

export function enumOf<const T extends readonly [string, ...string[]]>(values: T, label: string) {
  return z.enum(values, { error: `Choose a valid ${label}.` });
}
