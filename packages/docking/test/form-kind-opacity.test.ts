/**
 * `form-kind-opacity`, for the window: a form's kind is the host's label, and docking reads only what the form's flags say
 * (`formRail`, `formPanel`, `formWraps`, ...). Every form of a window renamed, the flags its old kind stood for said by the
 * form itself, is the same window: the same layout and notes, the same places for every drag, each item's `formKind` the
 * new label. Over the conformance rows' windows, generated ones, rails with titles, trays, anchors and floats of words.
 */
import { describe, expect, it } from "vitest";
import { FORM_KIND_TRAITS, formRail, formWraps, type FormTraits, type StackForm } from "@n-uf/placement/stack";
import { solve, type DockLayout, type DockState } from "../src";
import { targets } from "../src/drag";
import { CASES } from "../src/testing";
import { crowdedColumnRail, crowdedRail } from "./crowded-rail-windows";
import { anchorState, byId, column, group, panel, windowState } from "./fixture";
import { modelState } from "./model-window";

const FLAGS = Object.keys(FORM_KIND_TRAITS.open) as (keyof FormTraits)[];
const label = (kind: string): string => `custom:${kind}`;

/** The form under its new label, each flag its old kind stood for said by the form itself. */
const renamed = (f: StackForm): StackForm => ({ ...Object.fromEntries(FLAGS.map((n) => [n, FORM_KIND_TRAITS[f.kind]?.[n]])), ...f, kind: label(f.kind) });
const renameIn = (s: DockState): DockState => ({
  ...s,
  items: Object.fromEntries(Object.entries(s.items).map(([id, it]) => [id, { ...it, forms: Object.fromEntries(Object.entries(it.forms).map(([axis, forms]) => [axis, forms.map(renamed)])) }])),
});

/** What a host draws of a layout, less the names of the forms: the fits (`stack`, `free`) are placement's, with its own property. */
const drawnOf = (l: DockLayout): unknown =>
  JSON.parse(JSON.stringify(l, (key, value: unknown) => (key === "formKind" || key === "stack" || key === "free" ? undefined : value)));

const anchorFolded = (): DockState => {
  const s = anchorState();
  return { ...s, edges: s.edges.map((e) => (e.id === "anchor:thumbs" ? { ...e, foldable: true } : e)), items: { ...s.items, thumbs: { ...s.items["thumbs"]!, from: 1 } } };
};
/** The window with a group of words afloat, upright: its `wrap` form is passed over there. */
const wordsAfloat = (): DockState => ({ ...windowState(), floats: [{ id: "marks", rect: { x: 400, y: 300, width: 200, height: 200 }, orient: "column" }], edges: windowState().edges.map((e) => (e.id === "right" ? { ...e, items: ["findings"] } : e)) });
/** A panel column with a tray of words at its foot. */
const tray = (height: number): DockState => ({
  stage: { x: 0, y: 0, width: 900, height },
  edges: [column("col", "left", 0, ["p", "q", "g"], { zoneAccepts: { start: ["panel"], end: ["group"] } })],
  items: byId([panel("p", 1), panel("q", 2), group("g", 3, { align: "end" })]),
  floats: [],
  floatKinds: ["panel", "group"],
});
/** The inset only while a panel is docked. */
const insetWhenDocked = (panels: boolean): DockState => {
  const s = windowState();
  return { ...s, inset: { left: 12, right: 12 }, insetWhen: "docked", ...(panels ? {} : { edges: s.edges.filter((e) => e.side === "top" || e.side === "bottom") }) };
};

const WINDOWS: readonly DockState[] = [
  ...CASES.map((c) => c.state),
  ...Array.from({ length: 120 }, (_, k) => modelState(k + 1, k % 5 === 0)),
  // (Its right column has a group of words at its foot.)
  ...[900, 1100, 1300].flatMap((w) => [500, 800, 1100].map((h) => windowState(w, h))),
  tray(300),
  tray(700),
  crowdedRail(400),
  crowdedRail(1200),
  crowdedRail(400, { mode: "icons" }),
  crowdedColumnRail(400),
  crowdedColumnRail(1200, { mode: "icons" }),
  anchorFolded(),
  wordsAfloat(),
  insetWhenDocked(true),
  insetWhenDocked(false),
];

describe("form-kind-opacity", () => {
  it("a window whose forms have the host's own names, their flags said, is laid out the same", () => {
    const seen = { tab: 0, rail: 0, title: 0, menu: 0, wrapped: 0 };
    for (const s of WINDOWS) {
      const plain = solve(s);
      const named = solve(renameIn(s));
      expect(drawnOf(named)).toEqual(drawnOf(plain));
      for (const [id, it] of Object.entries(plain.items)) {
        const f = s.items[id]!.forms[it.axis]?.[it.form];
        // (Two tiles are docking's own, with its own name: the square of a rail member with no tile, and no form at all.)
        const own = !f || (it.rail !== undefined && !formRail(f));
        expect(named.items[id]!.formKind, id).toBe(own ? it.formKind : label(it.formKind));
        if (it.tab) seen.tab++;
        if (it.rail) seen.rail++;
        if (it.railTitle) seen.title++;
        if (it.inMenu) seen.menu++;
        if (f && formWraps(f)) seen.wrapped++;
      }
    }
    for (const [what, n] of Object.entries(seen)) expect(n, what).toBeGreaterThan(5);
  });

  it("and every drag of it has the same places", () => {
    const placesOf = (s: DockState, id: string): unknown => targets(s, id).map((t) => ({ id: t.id, place: t.place, priority: t.priority, hit: t.hit, hits: t.hits, slot: t.slot }));
    let places = 0;
    for (const s of WINDOWS.filter((_, k) => k % 6 === 0).concat(WINDOWS.slice(-9)))
      for (const [id, it] of Object.entries(s.items)) {
        if (it.fixed || it.closed) continue;
        const plain = placesOf(s, id);
        expect(placesOf(renameIn(s), id)).toEqual(plain);
        places += (plain as unknown[]).length;
      }
    expect(places).toBeGreaterThan(1000);
  });
});
