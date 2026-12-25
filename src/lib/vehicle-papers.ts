// The papers of a vehicle (owner, 25 Dec 2026). Pure.

export const PAPER_KINDS = ["insurance", "pollution", "fitness", "tax", "other"] as const;
export type PaperKind = (typeof PAPER_KINDS)[number];
export const isPaperKind = (v: unknown): v is PaperKind => typeof v === "string" && (PAPER_KINDS as readonly string[]).includes(v);

/** The four every vehicle page asks for; anything else is "other" with its own name. */
export const USUAL_PAPERS = PAPER_KINDS.filter((k) => k !== "other");
export const PAPER_LABEL_MAX = 40;
/** At most so many others for one vehicle. */
export const MAX_OTHER_PAPERS = 10;
