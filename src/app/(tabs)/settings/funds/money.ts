// Amounts on the forms: Indian grouping without the rupee sign ("40,00,000"). Pure; used on both sides.
const grouping = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

/** Paise → "40,00,000"; null → "". */
export const plain = (p: number | null | undefined) => (p === null || p === undefined ? "" : grouping.format(p / 100));

/** Like `plain`, but nothing typed (0) shows as an empty field. */
export const plainNz = (p: number | null | undefined) => (p ? plain(p) : "");
