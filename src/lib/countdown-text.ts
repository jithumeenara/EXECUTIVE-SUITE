// Time-to-go words, shared by the server (first paint) and <Countdown> (live).
// "in": "in 1 h 05 min" / "1 മണിക്കൂർ 5 മിനിറ്റിൽ"   "left": "1 h 05 min left" / "ഇനി 1 മണിക്കൂർ 5 മിനിറ്റ്"
export type CountdownKind = "in" | "left";

export function countdownText(ms: number, locale: "en" | "ml" = "en", kind: CountdownKind = "in"): string {
  if (ms <= 0) return kind === "left" ? (locale === "ml" ? "ഇപ്പോൾ തീരും" : "ending now") : locale === "ml" ? "ഇപ്പോൾ" : "now";
  const total = Math.ceil(ms / 60_000);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (locale === "ml") {
    if (kind === "left") return `ഇനി ${h === 0 ? `${m} മിനിറ്റ്` : m ? `${h} മണിക്കൂർ ${m} മിനിറ്റ്` : `${h} മണിക്കൂർ`}`;
    return h === 0 ? `${m} മിനിറ്റിൽ` : m ? `${h} മണിക്കൂർ ${m} മിനിറ്റിൽ` : `${h} മണിക്കൂറിൽ`;
  }
  const span = h === 0 ? `${m} min` : m ? `${h} h ${String(m).padStart(2, "0")} min` : `${h} h`;
  return kind === "left" ? `${span} left` : `in ${span}`;
}
