// Which stages a work goes through (REBUILD.md 6.6). Pure.
//
// - A category uses the usual stages, or its own list in its own order.
// - One work can add a stage or skip one just for itself.
// - A stage that carries one of the five marks is always in the list, because the sums and the
//   alerts count from it: it can neither be left out by a category nor skipped by a work.

/** The choice "a new stage" on a work's own page. */
export const NEW_STAGE = "new";

export interface StageRow {
  id: string;
  name: string;
  position: number;
  mark: string | null;
  usual: boolean;
}

export interface PlanRow {
  stageId: string;
  mode: string;
}

/** Puts a stage before the first one that comes later in Settings → Stages, else at the end. */
function place<T extends StageRow>(list: T[], s: T) {
  if (list.some((x) => x.id === s.id)) return;
  const i = list.findIndex((x) => x.position > s.position);
  if (i < 0) list.push(s);
  else list.splice(i, 0, s);
}

/** A category's stages: `own` holds the stage ids of its own list in order, empty for the usual ones. */
export function categoryStages<T extends StageRow>(active: readonly T[], own: readonly string[]): T[] {
  const all = [...active].sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
  if (own.length === 0) return all.filter((s) => s.usual || s.mark);
  const list = own.flatMap((id) => all.find((s) => s.id === id) ?? []);
  for (const s of all) if (s.mark) place(list, s);
  return list;
}

/** A work's stages: its category's, without the ones it skips and with the ones it adds. */
export function workStages<T extends StageRow>(active: readonly T[], own: readonly string[], plan: readonly PlanRow[]): T[] {
  const mode = new Map(plan.map((p) => [p.stageId, p.mode]));
  const list = categoryStages(active, own).filter((s) => s.mark || mode.get(s.id) !== "skipped");
  const all = [...active].sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
  for (const s of all) if (mode.get(s.id) === "added") place(list, s);
  return list;
}

/** What to keep for a stage the work wants (`use`) or not; null: nothing special, no row needed. */
export function planMode(inCategory: boolean, use: boolean): "usual" | "added" | "skipped" | null {
  if (use) return inCategory ? "usual" : "added";
  return inCategory ? "skipped" : null;
}

/** The stages after the current one that the file has not been at yet, in the list's order. A stage
 * this work added itself (`added`) is shown first when its place is already behind the file. */
export function stagesAhead<T extends StageRow>(list: readonly T[], currentId: string | null, visited: ReadonlySet<string>, currentPosition = -1, added: ReadonlySet<string> = new Set()): T[] {
  const i = currentId ? list.findIndex((s) => s.id === currentId) : -1;
  const rest = i >= 0 ? list.slice(i + 1) : currentId ? list.filter((s) => s.position > currentPosition) : list;
  const behind = list.filter((s) => added.has(s.id) && !rest.includes(s));
  return [...behind, ...rest].filter((s) => !visited.has(s.id));
}

const byOrder = (a: StageRow, b: StageRow) => a.position - b.position || a.name.localeCompare(b.name);

/** The stages a new one can be put right before: a category's own order may differ from the order of
 * all stages, and before some of them the new one would come out somewhere else. */
export function slotsBefore<T extends StageRow>(list: readonly T[], ahead: readonly T[]): T[] {
  return ahead.filter((x) => {
    const i = list.findIndex((s) => s.id === x.id);
    return i >= 0 && list.slice(0, i).every((s) => byOrder(s, x) < 0);
  });
}

/** Every stage's new position once one is put before `before` (null: at the end). `at` is the new one's. */
export function makeRoom(all: readonly StageRow[], before: string | null): { at: number; moved: { id: string; position: number }[] } {
  const order = [...all].sort(byOrder);
  const i = before ? order.findIndex((s) => s.id === before) : order.length;
  const at = i < 0 ? order.length : i;
  return { at, moved: order.map((s, k) => ({ id: s.id, position: k < at ? k : k + 1, was: s.position })).filter((s) => s.position !== s.was).map(({ id, position }) => ({ id, position })) };
}
