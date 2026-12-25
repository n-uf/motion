/**
 * What a solve takes over from the fit before (`FitOptions.previous`): the form each item keeps, and the give-way history
 * that still leads to those forms.
 */
import { itemSteps, type StackFit, type StackForm, type StackItem, type StackStep } from "./model";

/**
 * The form each item starts the solve in: the one `previous` had it in, else its own start (`start`). An item keeps its
 * form while `from` still allows it and the form at that index is still of the same kind; one whose `from` went down
 * since (a panel opened) starts over, and so does a new one or one whose forms changed. Where an item started then is its
 * first `form-down` note's `from`, or the form it had when it never moved.
 */
export function keptForms(items: readonly StackItem[], start: readonly number[], previous: StackFit, offered: (f: StackForm) => boolean): number[] {
  const had = new Map(previous.items.map((p) => [p.id, p]));
  const began = new Map<string, number>();
  for (const n of previous.notes) if (n.code === "form-down" && !began.has(n.id)) began.set(n.id, n.from);
  return items.map((it, i) => {
    const own = start[i]!;
    const p = had.get(it.id);
    if (!itemSteps(it) || !p || p.form < own || p.form >= it.forms.length || own < (began.get(it.id) ?? p.form)) return own;
    const f = it.forms[p.form]!;
    // The size isn't compared: a form re-measured (a badge gained a digit) is still the form it was. A smaller one
    // frees room, which the fresh fit takes (`need`), a larger one gives way from the kept forms.
    return f.kind === p.kind && offered(f) ? p.form : own;
  });
}

/** The steps of `previous` of the items whose steps still lead from their start (`start`) to the form they keep (`at`). */
export function keptSteps(items: readonly StackItem[], start: readonly number[], at: readonly number[], previous: StackFit | undefined): StackStep[] {
  if (!previous?.steps) return [];
  const byId = new Map(items.map((it, i) => [it.id, i]));
  const ends = new Map<string, number>();
  const good = new Set<string>(items.map((it) => it.id));
  for (const s of previous.steps) {
    const i = byId.get(s.id);
    if (i === undefined) continue;
    if (s.from !== (ends.get(s.id) ?? start[i]!)) good.delete(s.id);
    ends.set(s.id, s.to);
  }
  items.forEach((it, i) => {
    if ((ends.get(it.id) ?? start[i]!) !== at[i]) good.delete(it.id);
  });
  return previous.steps.filter((s) => good.has(s.id));
}
