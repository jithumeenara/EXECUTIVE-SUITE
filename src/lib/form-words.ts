// The answers of a form action in the chosen language (pure). The rules (Zod, uploads) speak English;
// each known sentence is looked up in the English word list and the same entry of the chosen list is
// shown. An unknown sentence stays as it is, so an error is never lost.
import type { FormState } from "@/lib/forms";

export function inLanguage(state: FormState, english: Record<string, string>, chosen: Record<string, string>): FormState {
  if (english === chosen) return state;
  const byWords = new Map(Object.entries(english).map(([key, words]) => [words, chosen[key] ?? words]));
  const say = (s: string) => byWords.get(s) ?? s;
  return {
    ...state,
    ...(state.error ? { error: say(state.error) } : {}),
    ...(state.fieldErrors ? { fieldErrors: Object.fromEntries(Object.entries(state.fieldErrors).map(([field, s]) => [field, say(s)])) } : {}),
  };
}
