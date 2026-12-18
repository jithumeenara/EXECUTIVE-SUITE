// Reading an amount typed in rupees (pure, unit-tested). Money is kept as integer paise.

/** ₹1,00,00,000: well inside a 32-bit column, far above any real office expense. */
export const MAX_PAISE = 1_000_000_000;

/** "1,250.50" → 125050. Null when it is not a positive amount of at most two decimals within the cap. */
export function parsePaise(value: string): number | null {
  const clean = value.replace(/[,\s₹]/g, "");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(clean)) return null;
  const paise = Math.round(Number(clean) * 100);
  return paise > 0 && paise <= MAX_PAISE ? paise : null;
}
