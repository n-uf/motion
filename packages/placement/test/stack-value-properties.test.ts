/**
 * Two properties of the stack over seeded stacks of every sort (panels, groups, words that wrap, titles, reserved rooms,
 * asked lengths, a fit before):
 *
 * - `form-kind-opacity`: a form's kind is a label. Every kind renamed, its flags said out loud, gives the same fits, gaps
 *   and dividers with the new labels in place of the old, whether the new label is unknown or another kind's.
 * - `stack-value-clone-invariance`: an input and a fit are plain values. Copied by `structuredClone` or through JSON they
 *   give the same fits, dividers, divider floors and drags as the originals.
 */
import { describe, expect, it } from "vitest";
import {
  dividers,
  FORM_KIND_TRAITS,
  fitStack,
  formMain,
  formMenu,
  formWraps,
  itemSteps,
  resetBetween,
  resizeBetween,
  stackGaps,
  type FitOptions,
  type FormTraits,
  type KnownStackFormKind,
  type StackFit,
  type StackForm,
  type StackInput,
  type StackItem,
} from "../src/stack";
import { sizesOf } from "../src/stack/sizes";
import { barGroup, group, panel, seeded } from "./stack-fixture";

const EPS = 1e-6;
const RUNS = 500;

const form = (kind: StackForm["kind"], main: StackForm["main"], cross: number, extra: Partial<StackForm> = {}): StackForm => ({ kind, main, cross: { natural: cross }, ...extra });

/** A random item: `id`, of one of the sorts a host makes. */
function randomItem(rnd: () => number, id: string, axis: StackInput["axis"]): StackItem {
  const used = Math.floor(rnd() * 6);
  const min = 10 + Math.floor(rnd() * 90);
  const more = Math.floor(rnd() * 120);
  const asked = rnd() < 0.4 ? { lengths: { [axis]: Math.floor(rnd() * 400) } } : {};
  const r = rnd();
  if (r < 0.4) return { ...panel(id, used, 100 + Math.floor(rnd() * 200), rnd() < 0.2), ...asked, ...(rnd() < 0.15 ? { from: 1 } : {}), ...(rnd() < 0.1 ? { fixed: true } : {}) };
  if (r < 0.6) return axis === "row" ? barGroup(id, used, rnd() < 0.2) : group(id, used, rnd() < 0.2);
  // A title: a fixed item that grows, and holds its natural length while the others can still step.
  if (r < 0.75) return { id, used, fixed: true, forms: [form("row", { min, natural: min + more, grows: true }, 24, { level: Math.floor(rnd() * 2) })], ...asked };
  if (r < 0.8) return { id, used, fixed: true, forms: [form("row", { min, natural: min }, 24)] };
  if (r < 0.9) {
    const wrap = { widths: [40, 55, 30, 45].slice(0, 2 + Math.floor(rnd() * 3)), row: 20, gap: 4, lead: 16 };
    const grows = rnd() < 0.5 ? { grows: true } : {};
    return { id, used, forms: [form("wrap", { min: 0, natural: 0, ...grows }, 0, { wrap }), form("icons", { min: 24, natural: 24 }, 28), form("menu", { min: 0, natural: 0 }, 0)] };
  }
  // A toolbar: compact variants of its row (one step group), then its handle and the menu.
  return {
    id,
    used,
    forms: [form("row", { min: min + 80, natural: min + 80 }, 24), form("row", { min: min + 30, natural: min + 30 }, 24, { rank: 1 }), form("fold", { min: 20, natural: 20 }, 24, { rank: 2, level: Math.floor(rnd() * 2) }), form("menu", { min: 0, natural: 0 }, 0, { rank: 3 })],
  };
}

interface Trial {
  readonly input: StackInput;
  readonly options: FitOptions;
  readonly extra: StackItem;
}

function trials(seed: number): Trial[] {
  const rnd = seeded(seed);
  return Array.from({ length: RUNS }, () => {
    const axis = rnd() < 0.5 ? "row" : "column";
    const items = Array.from({ length: 1 + Math.floor(rnd() * 6) }, (_, k) => randomItem(rnd, `i${k}`, axis));
    const input: StackInput = {
      axis,
      length: Math.floor(rnd() * 260 * items.length),
      cross: { min: 24, max: 120 + Math.floor(rnd() * 200), rail: 30 },
      items,
      gap: Math.floor(rnd() * 9),
      pad: { start: Math.floor(rnd() * 9), end: Math.floor(rnd() * 9) },
      menu: { main: 16 + Math.floor(rnd() * 25) },
      ownCross: rnd() < 0.5,
      strictCross: rnd() < 0.3,
    };
    const options: FitOptions = rnd() < 0.5 ? { previous: fitStack({ ...input, length: Math.floor(rnd() * 260 * items.length) }) } : {};
    return { input, options, extra: randomItem(rnd, "extra", axis) };
  });
}

/** A fit's dividers with how far each may move, and the least each drawn item is held to. */
const floorsOf = (input: StackInput, fit: StackFit): unknown => ({ dividers: dividers(input, fit), least: [...sizesOf(input, fit).least] });

describe("form-kind-opacity", () => {
  const KNOWN = Object.keys(FORM_KIND_TRAITS) as KnownStackFormKind[];
  const NAMES = Object.keys(FORM_KIND_TRAITS.open) as (keyof FormTraits)[];
  /** Every known kind's name moved on to the next one's: labels that say the wrong thing. */
  const lying = (kind: string): string => KNOWN[(KNOWN.indexOf(kind as KnownStackFormKind) + 1) % KNOWN.length]!;
  const unknown = (kind: string): string => `custom:${kind}`;

  for (const [what, rename] of [["unknown kinds", unknown], ["other kinds' names", lying]] as const) {
    it(`the stack is the same under ${what}`, () => {
      /** The form under its new label, each flag its old kind stood for said by the form itself. */
      const formAs = (f: StackForm): StackForm => ({ ...Object.fromEntries(NAMES.map((n) => [n, FORM_KIND_TRAITS[f.kind]![n]])), ...f, kind: rename(f.kind) });
      const itemAs = (it: StackItem): StackItem => ({ ...it, forms: it.forms.map(formAs) });
      const inputAs = (input: StackInput): StackInput => ({ ...input, items: input.items.map(itemAs) });
      const fitAs = (fit: StackFit): StackFit => ({ ...fit, items: fit.items.map((p) => ({ ...p, kind: rename(p.kind) })) });
      const count = { stepped: 0, menu: 0, wrapped: 0, dividers: 0, gaps: 0 };
      for (const { input, options, extra } of trials(7301)) {
        const renamed = inputAs(input);
        const renamedOptions: FitOptions = options.previous ? { previous: fitAs(options.previous) } : {};
        const fit = fitStack(input, options);
        expect(fitStack(renamed, renamedOptions)).toEqual(fitAs(fit));
        expect(floorsOf(renamed, fitAs(fit))).toEqual(floorsOf(input, fit));
        const gaps = stackGaps(input, extra, options);
        expect(stackGaps(renamed, itemAs(extra), renamedOptions)).toEqual(gaps.map((g) => (g.fits ? { ...g, input: inputAs(g.input), fit: fitAs(g.fit) } : g)));
        if (fit.steps!.length > 0) count.stepped++;
        if (fit.menu) count.menu++;
        if (fit.items.some((p, i) => formWraps(input.items[i]!.forms[p.form]!))) count.wrapped++;
        count.dividers += dividers(input, fit).length;
        count.gaps += gaps.filter((g) => g.fits).length;
      }
      for (const n of Object.values(count)) expect(n).toBeGreaterThan(50);
    });
  }
});

describe("stack-value-clone-invariance", () => {
  const COPIES: readonly (readonly [string, <T>(value: T) => T])[] = [
    ["structuredClone", (value) => structuredClone(value)],
    ["a JSON round trip", <T>(value: T) => JSON.parse(JSON.stringify(value)) as T],
  ];

  for (const [what, copy] of COPIES) {
    it(`fits, divider floors and drags are the same through ${what}`, () => {
      const rnd = seeded(7402);
      const count = { room: 0, short: 0, squeezed: 0, held: 0, dragged: 0, grown: 0 };
      for (const { input, options } of trials(7401)) {
        const fit = fitStack(input, options);
        const copied = copy(fit);
        expect(copied).toEqual(fit);
        expect(fitStack(copy(input), copy(options))).toEqual(fit);
        // The floors, from a copy of either side or of both.
        const floors = floorsOf(input, fit);
        for (const [i, f] of [[input, copied], [copy(input), fit], [copy(input), copied]] as const) expect(floorsOf(i, f)).toEqual(floors);
        const sizes = sizesOf(input, fit);
        expect(sizesOf(copy(input), copied)).toEqual(sizes);
        // The next fit reads the one before as a value too: its history survives the copy.
        const longer: StackInput = { ...input, length: input.length + 80 };
        const next = fitStack(longer, { previous: fit });
        expect(fitStack(longer, { previous: copied })).toEqual(next);
        for (const d of dividers(input, fit)) {
          const delta = Math.floor(rnd() * 200) - 100;
          const dragged = resizeBetween(input, d.before, d.after, delta, { previous: fit });
          expect(resizeBetween(copy(input), d.before, d.after, delta, { previous: copied })).toEqual(dragged);
          expect(resetBetween(copy(dragged), d.before, d.after, { previous: copied })).toEqual(resetBetween(dragged, d.before, d.after, { previous: fit }));
          if (dragged !== input) count.dragged++;
        }
        if (sizes.scale > 1 + EPS) count.room++;
        if (sizes.tight > 0 && sizes.tight < 1) count.short++;
        if (sizes.tight === 0) count.squeezed++;
        if (input.items.some((it, i) => !itemSteps(it) && sizes.least.get(it.id)! > formMain(it.forms[fit.items[i]!.form]!, "min", fit.cross) + EPS)) count.held++;
        if (next.items.some((p, i) => p.form < fit.items[i]!.form)) count.grown++;
      }
      for (const n of Object.values(count)) expect(n).toBeGreaterThan(50);
    });
  }

  // A fit a host builds by hand may leave out what it doesn't know: `need` and `steps` are optional. The floors then come from
  // the forms and the length alone, whether the title still holds its natural length or has let it go.
  for (const [what, length, held] of [["held", 300, true], ["let go", 170, false]] as const) {
    it(`a fit with no \`steps\` and no \`need\` has the floors of the whole one: a title ${what}`, () => {
      const open = (id: string): StackItem => ({ id, used: 1, forms: [form("open", { min: 60, natural: 120, grows: true }, 24)] });
      const input: StackInput = {
        axis: "row",
        length,
        cross: { min: 24, max: 24, rail: 24 },
        items: [
          { id: "title", used: 0, fixed: true, forms: [form("row", { min: 40, natural: 160, grows: true }, 24, { level: 1 })] },
          open("a"),
          open("b"),
          // (Its step comes before the title lets go at a lower level than the title's, after it at the same one.)
          { id: "tools", used: 0, forms: [form("row", { min: 40, natural: 40 }, 24), form("icons", { min: 10, natural: 10 }, 24, { level: held ? 0 : 1 })] },
        ],
      };
      const fit = fitStack(input);
      expect(fit.notes.some((n) => n.code === "overflow")).toBe(false);
      expect(fit.steps!.map((s) => [s.id, s.held])).toEqual([["tools", held]]);
      expect(sizesOf(input, fit).least.get("title")).toBe(held ? 160 : 40);
      const byHand: StackFit = { ...fit, steps: undefined, need: undefined };
      expect(sizesOf(input, byHand)).toEqual(sizesOf(input, fit));
      expect(dividers(input, fit).length).toBeGreaterThan(0);
      expect(floorsOf(input, byHand)).toEqual(floorsOf(input, fit));
    });
  }

  it("the sizes read back from a fit are the ones it was drawn by", () => {
    let checked = 0;
    for (const { input, options } of trials(7403)) {
      const fit = fitStack(input, options);
      if (fit.notes.some((n) => n.code === "overflow")) continue;
      const { tight, scale, least } = sizesOf(input, fit);
      fit.items.forEach((p, i) => {
        const item = input.items[i]!;
        const f = item.forms[p.form]!;
        if (formMenu(f)) return;
        const min = least.get(p.id)!;
        const own = item.lengths?.[input.axis];
        const ask = f.main.grows && own !== undefined && own > EPS ? own : Math.max(min, formMain(f, "natural", fit.cross));
        // With room a growing form is drawn at its ask times the scale, its least at least; short, part of the way to its ask.
        const want = tight < 1 ? min + (Math.max(min, ask) - min) * tight : Math.max(min, f.main.grows ? ask * scale : ask);
        expect(input.axis === "column" ? p.rect.height : p.rect.width).toBeCloseTo(want, 6);
        checked++;
      });
    }
    expect(checked).toBeGreaterThan(RUNS);
  });
});
