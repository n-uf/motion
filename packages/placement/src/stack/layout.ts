/**
 * `fitStack`: which form each item of a stack takes, and where it goes.
 *
 * 1. Every item starts in its largest form it may take (`forms[from]`, default the first).
 * 2. The stack's cross size is the largest `cross.natural` among the items whose form sets it (an open panel's, by
 *    default), clamped to the limits; with none, the rail width.
 * 3. Cross-fit: an item whose form doesn't set the cross size and whose `cross.min` is over it steps down until it
 *    fits (a group never sets a column's width, so a group alone becomes a rail of icons); so does one whose form does
 *    set it but whose `cross.min` is over the limits' `max`, with `strictCross` (an open panel in a thin bar becomes a
 *    header; without the option it is only clamped). Cross size never steps an item into the menu: when only the menu is
 *    left it keeps its last drawn form and a `too-wide` note says so.
 * 4. Give-way: while the smallest sizes (`main.min`, plus the gaps and the padding) don't fit the length, one item
 *    steps down. Each item's next step goes to the first later form that shortens the stack (a smaller total: the
 *    form's `main.min`, the » entry when the form is the menu, the gaps gained or lost); forms that don't are skipped,
 *    and an item with none stays. Of those steps the one into the lowest `level`, then the lowest `rank`, is taken; ties
 *    go unkept before kept, then the item used longest ago, then the later in the stack. A `menu` form takes no room;
 *    the » entry does, while any item is in it. The first item into the menu opens the entry: when it is stuck (no
 *    shorter form but the menu) and alone is shorter than the entry, the stuck items go in as one batch, in give-way
 *    order, as few as together shorten the stack, never one whose menu form is of a higher level than another item's
 *    open step; if all of them together don't, they stay. A `fold` form is an ordinary form with its own length. Steps 2
 *    to 4 repeat until nothing changes: a panel folding can narrow the column, which asks more of the groups.
 * 5. The length is shared (`sizes.ts`): the room left goes to the forms that grow.
 * 6. Squeezed (`squeeze.ts`): when no item can give more way and the stack is still too long (the `overflow` note, `over`
 *    px), it is still drawn inside its length. A fit without `overflow` is never squeezed.
 *
 * A `fixed` item takes part in none of steps 1 to 4: it keeps its first allowed form, counts toward the length, and the
 * others give way around it. In step 5 it shrinks and grows like any item. A fixed item with `stepping` takes every step
 * like an item that isn't fixed: the solver reads "takes no steps" (`itemSteps`), never `fixed` itself.
 *
 * `ownCross` changes only how wide an item is drawn (`place.ts`). The solver reads a form's kind through its flags only,
 * each defaulting from the kind's traits; a kept fit's form is matched at its index by its kind, a label compared and
 * never read. `gap` sits between neighboring drawn items (the » entry is one), `pad` before the first and after the last;
 * both count toward the length and the rects include them, so an app draws at the rects.
 *
 * The solver has no open or closed state: it lays out the items it is given, and a consumer closes a panel by not
 * passing it (or by starting it at a later form with `from`). An item with no forms is left out (`no-forms`). Pure:
 * same input, same fit, and nothing about a fit is kept but the fit itself.
 */
import { EPS } from "../geometry";
import { measureOf } from "./measure";
import { formLevel, formMenu, formRank, formStepGroup, formWraps, itemSteps, menuMain, spacingOf, type FitOptions, type PlacedStackItem, type StackFit, type StackForm, type StackInput, type StackItem, type StackMenu, type StackNote, type StackStep } from "./model";
import { placeItems } from "./place";
import { keptForms, keptSteps } from "./previous";
import { shareLength } from "./sizes";
import { squeeze, type StackSpacing } from "./squeeze";

const isMenu = formMenu;
const finite = (x: number): number => (Number.isFinite(x) ? x : 0);

/** Two forms in the give-way order by level, then rank: negative when a step into `fa` comes before one into `fb`. */
const formOrder = (fa: StackForm, fb: StackForm): number => formLevel(fa) - formLevel(fb) || formRank(fa) - formRank(fb);

/**
 * The give-way order, the one comparator every order of the solver reads: negative when item `a` (at index `a`, in or
 * stepping into form `fa`) gives way before item `b`. The lower level first, then the lower rank (of the form that
 * counts: the one an item steps into while it gives way, the one it is in when it is squeezed or grows back), then
 * unkept before kept, then the item used longest ago, and only then the later in the stack. Every key is read for every
 * item, fixed ones too: an item with no `kept` is unkept, and items alike in level, rank, `kept` and `used` (fixed parts
 * a host gives one age) go from the end backward. Growing back reads it the other way round.
 */
function givesWayBefore(items: readonly StackItem[], a: number, fa: StackForm, b: number, fb: StackForm): number {
  const order = formOrder(fa, fb);
  if (order !== 0) return order;
  const ka = items[a]!.kept ? 1 : 0;
  const kb = items[b]!.kept ? 1 : 0;
  if (ka !== kb) return ka - kb;
  const ua = items[a]!.used;
  const ub = items[b]!.used;
  // (as the step order always read it: an age that isn't a number never puts its item first)
  if (ua !== ub) return ua < ub ? -1 : 1;
  return b - a;
}

/**
 * The item that gives way next, among those with a step (`to[i]`, the form it would take, or -1): first in the give-way
 * order by the level and rank of the form it steps into.
 */
function victim(items: readonly StackItem[], to: readonly number[]): number {
  let best = -1;
  for (let i = 0; i < items.length; i++) {
    if (to[i]! < 0 || !itemSteps(items[i]!)) continue;
    if (best < 0 || givesWayBefore(items, i, items[i]!.forms[to[i]!]!, best, items[best]!.forms[to[best]!]!) < 0) best = i;
  }
  return best;
}

/**
 * `fitStack(input, options?)`. With `options.previous` (the fit the stack had before) the forms it chose are kept while
 * they still fit: the solve starts from them instead of from every item's largest form, so a change of ages alone
 * (a press on a header) reshapes nothing, and ages decide only who gives way anew when the length shrank or an item
 * was added or opened. When the stack got wider across (a wider limit lets a panel open wider, and the forms that stepped
 * down for the old width may come back) the fresh fit is taken. When the forms kept leave more spare length than they did
 * (the length grew, a gap or a size shrank; `need` is what each fit says its forms need) room comes back in the reverse
 * of giving way (`FitOptions.previous` has the whole rule). A `previous` with no `need` (one an app built by hand) is no
 * help and the fresh fit is returned.
 */
export function fitStack(input: StackInput, options: FitOptions = {}): StackFit {
  const fresh = solve(input);
  const previous = options.previous;
  if (!previous || previous.need === undefined) return fresh;
  const seed = { need: 0 };
  const kept = solve(input, previous, seed);
  if (kept.cross > previous.cross + EPS) return fresh;
  const moreLength = Math.max(0, kept.length) - seed.need > previous.length - previous.need + EPS;
  if (!moreLength) return kept;
  // With the give-way history, room comes back by undoing it from the last step (exactly the reverse); without one (a
  // previous fit built by hand, or by an older version), a fresh fit that is a pure gain is taken.
  const gain = !previous.steps && fresh.items.every((p, i) => p.form <= kept.items[i]!.form) && fresh.items.some((p, i) => p.form < kept.items[i]!.form);
  return gain ? fresh : solve(input, previous, { need: 0 }, true);
}

/**
 * `seed.need` (when given) is told the length the forms taken from `previous` need under this input, before any step.
 * With `grow` the forms taken from `previous` grow back while the stack still fits, in the reverse of give-way order.
 */
function solve(input: StackInput, previous?: StackFit, seed?: { need: number }, grow = false): StackFit {
  const length = Math.max(0, finite(input.length));
  const items = input.items.filter((it) => it.forms.length > 0);
  // A `title` form is offered only with `input.titles`; otherwise it is passed over like a form that isn't there.
  const offered = (f: StackForm): boolean => f.title !== true || input.titles === true;
  /** The first form at or after `j` that is offered (`j` itself when none is: an item keeps a form to draw). */
  const offeredFrom = (it: StackItem, j: number): number => {
    for (let k = j; k < it.forms.length; k++) if (offered(it.forms[k]!)) return k;
    return j;
  };
  const start = items.map((it) => offeredFrom(it, Math.min(Math.max(0, Math.floor(finite(it.from ?? 0))), it.forms.length - 1)));
  const at = previous ? keptForms(items, start, previous, offered) : [...start];
  const form = (i: number): StackForm => items[i]!.forms[at[i]!]!;
  const idx = items.map((_, i) => i);
  const measure = measureOf(input, items, form);
  const { cross: crossOf, tooWide, inMenu, holds } = measure;

  // The give-way history: carried on from `previous`, then every step taken here. Room coming back undoes it from the last step.
  const hist: StackStep[] = keptSteps(items, start, at, previous);
  const withHistory = new Set<string>(hist.map((s) => s.id));
  let batches = hist.reduce((n, s) => (s.batch !== undefined ? Math.max(n, s.batch + 1) : n), 0);
  const firstStep: number[] = [];
  const menuOrder: number[] = [];
  const step = (i: number, j: number, batch?: number): void => {
    if (!firstStep.includes(i)) firstStep.push(i);
    hist.push({ id: items[i]!.id, from: at[i]!, to: j, ...(batch !== undefined ? { batch } : {}), ...(idx.some(holds) ? { held: hold } : {}) });
    withHistory.add(items[i]!.id);
    at[i] = j;
    if (isMenu(form(i)) && !menuOrder.includes(i)) menuOrder.push(i);
  };
  // Items kept from the previous fit give way (and entered the menu) in the order its notes say, then the rest by place.
  const named = (code: "form-down" | "to-menu"): number[] => (previous ? previous.notes.filter((n) => n.code === code).map((n) => items.findIndex((it) => it.id === (n as { id: string }).id)) : []);
  for (const i of [...named("form-down"), ...idx]) if (i >= 0 && at[i]! > start[i]! && !firstStep.includes(i)) firstStep.push(i);
  // An item that starts in the menu is in it from the start.
  for (const i of [...named("to-menu"), ...idx]) if (i >= 0 && isMenu(form(i)) && !menuOrder.includes(i)) menuOrder.push(i);

  /** Whether the growing fixed items hold their natural length (`StackMeasure.holds`): on while the steps before their shrink come first. */
  let hold = idx.some(holds);
  /** The level of the title's shrink: the lowest level of a holding item's form (none: no level caps the hold). */
  const holdLevel = (): number => idx.reduce((m, i) => (holds(i) ? Math.min(m, formLevel(form(i))) : m), Infinity);
  // A wrap form's length follows the cross size the forms make now.
  const wraps = items.some((it) => it.forms.some(formWraps));
  /** The shortest the stack can be drawn now: the smallest sizes, the » entry, the gaps and the padding. */
  const minSumWith = (held: boolean): number => measure.leastSum(held, wraps ? crossOf() : 0);
  const minSum = (): number => minSumWith(hold);
  /** Whether stepping item `i` to form `j` keeps its form's step group (a compact variant of the form it is in). */
  const sameKind = (i: number, j: number): boolean => formStepGroup(items[i]!.forms[j]!) === formStepGroup(form(i));
  /** The form item `i` would step to: the first later one that shortens the stack, else -1 (it stays). */
  const stepTo = (i: number): number => {
    const from = at[i]!;
    const base = minSum();
    let found = -1;
    for (let j = from + 1; j < items[i]!.forms.length && found < 0; j++) {
      if (!offered(items[i]!.forms[j]!)) continue;
      at[i] = j;
      if (minSum() < base - EPS) found = j;
    }
    at[i] = from;
    return found;
  };
  /** The first form after item `i`'s current one that `is` accepts, or -1. */
  const formAfter = (i: number, is: (f: StackForm) => boolean): number => items[i]!.forms.findIndex((f, j) => j > at[i]! && is(f));
  /** The menu form an item with no shorter form (`to[i]` is -1) would step into while the » entry doesn't exist, per item, or -1. */
  const menuPool = (to: readonly number[]): number[] => idx.map((i) => (to[i]! < 0 && !inMenu() && itemSteps(items[i]!) ? formAfter(i, isMenu) : -1));
  /**
   * The items to step into the menu together, as [item, form] pairs in give-way order: the fewest from `pool` (the form
   * each would take, -1 for an item not in it) that together shorten the stack, entry and gaps counted. Null when even
   * all of them don't.
   */
  const menuBatch = (pool: readonly number[]): [number, number][] | null => {
    const saved = [...at];
    const base = minSum();
    const left = [...pool];
    const batch: [number, number][] = [];
    let found = false;
    for (let b = victim(items, left); b >= 0 && !found; b = victim(items, left)) {
      batch.push([b, left[b]!]);
      at[b] = left[b]!;
      left[b] = -1;
      found = minSum() < base - EPS;
    }
    at.splice(0, at.length, ...saved);
    return found ? batch : null;
  };
  /**
   * Whether item `i` steps down at cross size `cross`: too wide for it and a next form that isn't the menu (cross size
   * never puts an item in the »: an item too wide in its last drawn form keeps it). The way down takes this step, so
   * the way back never grows into a form that would take it, and does grow into one too wide that has none.
   */
  const stepsAcross = (i: number, cross: number): boolean => {
    const next = itemSteps(items[i]!) && tooWide(i, cross) ? formAfter(i, offered) : -1;
    return next >= 0 && !isMenu(items[i]!.forms[next]!);
  };

  // What the forms need at least, every growing fixed item at its minimum (the measure room coming back is read by).
  if (seed) seed.need = minSumWith(false);
  if (grow) {
    // Room came back and the kept forms fit: they grow back one at a time, the reverse of how they gave way (the form an
    // item is in now was stepped into at its level and rank, so the give-way order backwards: the highest level, then
    // the highest rank first, then `kept`, the newest used, the earlier in the stack). An item goes back to the nearest
    // earlier form the stack still fits with, the cross size unchanged: a larger form is what counts, not a longer stack
    // (the last item leaving the menu takes the » entry with it).
    const comesBefore = (a: number, b: number): boolean => givesWayBefore(items, b, items[b]!.forms[at[b]!]!, a, items[a]!.forms[at[a]!]!) < 0;
    // With the give-way history: undo it from the last step (a batch into the menu comes out together) while the stack
    // still fits; the first step that can't be undone stops all growth. Exactly the reverse of giving way.
    const index = new Map(items.map((it, i) => [it.id, i]));
    let stuck = false;
    const undoes = (n: number, c0: number): boolean => {
      const group = hist.slice(hist.length - n);
      const changed = [...new Set(group.map((s) => index.get(s.id)!))];
      const was = changed.map((i) => at[i]!);
      // A step taken while the growing fixed items held their natural length (its `held`) comes back only when they still
      // do; a step taken after their shrink, with them at their least. A step from an older history (no levels then, and
      // no `held`) is read as that version did: a step to a form of the same kind (a compact variant) was held.
      const forms = (s: StackStep) => items[index.get(s.id)!]!.forms;
      const held = (s: StackStep): boolean => s.held ?? formStepGroup(forms(s)[s.from]!) === formStepGroup(forms(s)[s.to]!);
      hold = group.every(held) && idx.some(holds);
      for (const s of [...group].reverse()) at[index.get(s.id)!] = s.from;
      if (minSum() <= length + EPS && crossOf() === c0 && changed.every((j) => !stepsAcross(j, c0))) return true;
      changed.forEach((i, k) => (at[i] = was[k]!));
      return false;
    };
    while (hist.length > 0) {
      const c0 = crossOf();
      const last = hist[hist.length - 1]!;
      let n = 1;
      if (last.batch !== undefined) while (n < hist.length && hist[hist.length - 1 - n]!.batch === last.batch) n++;
      // An item goes back to the nearest earlier form the stack fits with: when undoing its last step doesn't fit, its
      // steps just before it (in a row at the end of the history) are undone with it.
      let took = 0;
      for (let m = n; m <= hist.length && took === 0; m++) {
        if (m > n && (last.batch !== undefined || hist[hist.length - m]!.id !== last.id)) break;
        if (undoes(m, c0)) took = m;
      }
      if (took === 0) {
        stuck = true;
        break;
      }
      hist.length -= took;
    }
    // Without a history (a previous fit built by hand, or items whose steps it lost): the items next in the reverse of
    // give-way order. Strictly as a stack: only the item next in that order may grow. When it can't, growth stops; no
    // item behind it jumps the queue (a leading group never opens while a trailing one that gave way after it stays
    // folded).
    hold = false;
    while (!stuck) {
      const c0 = crossOf();
      const fitsWith = (changed: readonly number[]): boolean => minSum() <= length + EPS && crossOf() === c0 && changed.every((j) => !stepsAcross(j, c0));
      const queue = idx.filter((i) => itemSteps(items[i]!) && at[i]! > start[i]! && !withHistory.has(items[i]!.id)).sort((a, b) => (comesBefore(a, b) ? -1 : 1));
      const next = queue[0];
      if (next === undefined) break;
      const cur = at[next]!;
      let to = -1;
      for (let k = cur - 1; k >= start[next]! && to < 0; k--) {
        if (!offered(items[next]!.forms[k]!)) continue;
        at[next] = k;
        if (fitsWith([next])) to = k;
      }
      at[next] = to >= 0 ? to : cur;
      if (to >= 0) continue;
      // The next item can't grow alone. Items in the menu may still come out, the fewest in the same order that fit
      // (together when only their leaving together removes the » entry), but only while that keeps the order: an item
      // leaves the menu only with every menu item ahead of it, only for a form no fewer steps down from its start than
      // every item ahead of it that isn't in the menu (the items that opened the entry went in together, after the others
      // had stepped down as far as they could), and never ahead of an item whose step down ranked higher than its own
      // step into the menu (that step came after it: room returns to the most recent give-way first). Steps count from
      // each item's `from`.
      const inside: number[] = [];
      for (const [q, i] of queue.entries()) {
        if (!isMenu(form(i))) continue;
        const ahead = queue.slice(0, q);
        if (!ahead.every((j) => isMenu(form(j)) || (at[i]! - 1 - start[i]! >= at[j]! - start[j]! && formOrder(form(i), form(j)) >= 0))) break;
        inside.push(i);
      }
      let out = false;
      for (let n = 1; n <= inside.length && !out; n++) {
        const group = inside.slice(0, n);
        const was = group.map((i) => at[i]!);
        for (const i of group) at[i] = at[i]! - 1;
        if (fitsWith(group)) out = true;
        else group.forEach((i, k) => (at[i] = was[k]!));
      }
      if (!out) break;
    }
  }
  // The title holds unless the history it keeps has a step taken after its shrink: then it has shrunk already, and the
  // steps go on from there, as they did on the way down.
  hold = idx.some(holds) && !hist.some((s) => s.held === false);
  let overflow = 0;
  // Every pass steps at least one item one form (by cross size or by length), so twice the forms is more than enough.
  const guard = 2 * items.reduce((s, it) => s + it.forms.length, 0) + 2;
  for (let n = 0; n <= guard; n++) {
    const across = crossOf();
    // Too wide for the stack: step down, but never into the menu (that is the length's call).
    const wide = idx.filter((i) => stepsAcross(i, across));
    for (const i of wide) step(i, formAfter(i, offered));
    if (wide.length > 0) continue;
    const over = minSum() - length;
    if (over <= EPS) break;
    // A fixed item never gives way (it has no step), unless it is `stepping`.
    const to = idx.map((i) => (itemSteps(items[i]!) ? stepTo(i) : -1));
    // Items that can't shorten the stack on their own but have the menu ahead: while the » entry doesn't exist, the
    // first one in costs the entry, so they go in together or not at all.
    const pool = menuPool(to);
    if (hold) {
      // First the steps that keep a form's kind (compact variants) at the lowest open level, the title's shrink counted
      // at its own level, the growing fixed items at their natural length; with none left, they may shrink (`hold` off)
      // and the other steps follow. So a step of a higher level (a pinned group's) comes only after the title shrank.
      const low = idx.reduce((m, i) => (to[i]! >= 0 ? Math.min(m, formLevel(items[i]!.forms[to[i]!]!)) : m), holdLevel());
      const variant = victim(
        items,
        idx.map((i) => (to[i]! >= 0 && sameKind(i, to[i]!) && formLevel(items[i]!.forms[to[i]!]!) <= low ? to[i]! : -1)),
      );
      if (variant >= 0) {
        step(variant, to[variant]!);
        continue;
      }
      // A step of a lower level than the title's shrink comes before it whatever its kind, a batch into the » included:
      // it is taken below, the title still held. With none, the title may shrink.
      const top = holdLevel();
      const below = pool.map((j, i) => (j >= 0 && formLevel(items[i]!.forms[j]!) < top ? j : -1));
      if (low >= top && menuBatch(below) === null) {
        hold = false;
        continue;
      }
    }
    const v = victim(
      items,
      idx.map((i) => (to[i]! >= 0 ? to[i]! : pool[i]!)),
    );
    if (v >= 0 && to[v]! < 0) {
      // (a batch never takes a step into a level above an open step's: a stuck item of a higher level joins it only while
      // no other item has a step of a lower level left, the batch's own level first by the give-way order)
      const open = idx.reduce((m, i) => (to[i]! >= 0 && itemSteps(items[i]!) ? Math.min(m, formLevel(items[i]!.forms[to[i]!]!)) : m), Infinity);
      const batch = menuBatch(pool.map((j, i) => (j >= 0 && formLevel(items[i]!.forms[j]!) <= open ? j : -1)));
      if (batch) {
        const id = batches++;
        for (const [i, j] of batch) step(i, j, id);
        continue;
      }
    }
    const w = v >= 0 && to[v]! >= 0 ? v : victim(items, to);
    if (w < 0) {
      overflow = items.length > 0 ? over : 0;
      break;
    }
    step(w, to[w]!);
  }

  // The forms are chosen: the length shared among them, squeezed when they don't fit it, and each item placed.
  const cross = crossOf();
  const squeezed = overflow > EPS;
  const { size } = shareLength({ input, items, form, measure, length, cross, held: hold });
  let spacing: StackSpacing = { ...spacingOf(input), entry: inMenu() ? menuMain(input) : 0 };
  if (squeezed) {
    const drawn = [...size.keys()];
    const inOrder = (group: readonly number[]): readonly number[] => {
      const order = [...group].sort((a, b) => givesWayBefore(items, a, form(a), b, form(b)));
      return order;
    };
    const gaps = Math.max(0, drawn.length + (inMenu() ? 1 : 0) - 1);
    spacing = squeeze(overflow, size, spacing, { reserved: drawn.filter((i) => !itemSteps(items[i]!)), movable: drawn.filter((i) => itemSteps(items[i]!)), grows: (i) => form(i).main.grows === true, inOrder, gaps });
  }
  const { rects, entry: menuRect } = placeItems(input, form, size, spacing, { length, cross, squeezed });
  const inside = idx.filter((i) => isMenu(form(i)));
  const menu: StackMenu | null = inside.length > 0 ? { rect: menuRect, items: inside.map((i) => items[i]!.id) } : null;

  const placed: PlacedStackItem[] = idx.map((i) => ({ id: items[i]!.id, form: at[i]!, kind: form(i).kind, rect: isMenu(form(i)) ? menuRect : rects.get(i)! }));

  const notes: StackNote[] = [];
  for (const it of input.items) if (it.forms.length === 0) notes.push({ code: "no-forms", id: it.id });
  for (const i of firstStep) if (at[i]! > start[i]!) notes.push({ code: "form-down", id: items[i]!.id, from: start[i]!, to: at[i]! });
  for (const i of menuOrder) if (isMenu(form(i))) notes.push({ code: "to-menu", id: items[i]!.id });
  for (const i of idx) if (tooWide(i, cross)) notes.push({ code: "too-wide", id: items[i]!.id });
  if (squeezed) notes.push({ code: "overflow", over: overflow });
  return { axis: input.axis, length, cross, items: placed, menu, notes, need: minSumWith(false), steps: hist };
}
