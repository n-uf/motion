/**
 * Where folded columns go: the side's rail (each folded column's members along it, in ring order, the tiles that don't
 * fit in its » at the end) or, with
 * `handFold: "ride"`, title bars riding over the side's first open column.
 */
import { rect, type Rect } from "@n-uf/placement";
import { fitStack, formRail, type StackForm, type StackInput } from "@n-uf/placement/stack";
import { controlsOf, formsOf, railModeOf, startOf, zoneOf } from "../helpers";
import type { Col, GiveWay } from "./columns";
import type { Draft } from "./draft";
import { finite, px, zoneSorted } from "./order";
import { railMenuForm, railMenuRank, tileFrom } from "./rail-menu";

/** A riding column's bars: each member's folded form, in zone order. */
function riderBars(d: Draft, c: Col): { id: string; form: number; f: StackForm | undefined; h: number }[] {
  const { state } = d;
  return zoneSorted(state, c.visible).map((id) => {
    const forms = formsOf(state.items[id]!, "column");
    const form = forms.length === 0 ? 0 : startOf(state.items[id]!, forms);
    return { id, form, f: forms[form], h: px(forms[form]?.main.natural) };
  });
}

/** How tall the riders' bars are together: the room the host column leaves them on top. */
export const ridersHeight = (d: Draft, riders: readonly Col[]): number => riders.reduce((s, c) => s + riderBars(d, c).reduce((t, b) => t + b.h, 0), 0);

/** Lays the riders' bars over the host column `host` (laid already), from `top` down. */
export function layRiders(d: Draft, host: Col, riders: readonly Col[], top: number): void {
  const { state, items, edges } = d;
  const hr = edges[host.edge.id]!.rect;
  let y = top;
  for (const c of riders) {
    const bars = riderBars(d, c);
    const y0 = y;
    for (const b of bars) {
      const at = rect(hr.x, y, hr.width, b.h);
      const it = state.items[b.id]!;
      items[b.id] = { rect: at, ...controlsOf(b.f), kind: it.kind, axis: "column", form: b.form, formKind: b.f?.kind ?? "header", edge: c.edge.id, zone: zoneOf(it), rides: host.edge.id, folded: "hand", foldedBy: "hand" };
      y += b.h;
    }
    d.inputs.edges[c.edge.id] = c.solved.input;
    edges[c.edge.id] = { side: c.edge.side, ring: finite(c.edge.ring, 0), rect: rect(hr.x, y0, hr.width, y - y0), cross: 0, menu: null, items: bars.map((b) => b.id), tabs: [], stack: c.solved.stack, free: c.solved.free, rides: host.edge.id, folded: "hand" };
  }
}

/**
 * Lays the side's rail at `railRect`: each railed column's members, in zone order, ring by ring, as one stack along the
 * rail. Each member offers its rail forms (its title while the side shows titles and every member has a tile, then its
 * tile; a member with no tile, a square of the rail's width), then the rail's » form: titles step down to tiles by the
 * ladder, then the tiles that give way first go into the » at the rail's end, and both come back in exact reverse
 * (`stack` carries the history). Every member steps (none is passed as fixed), so every one can go into the ».
 */
export function layRail(d: Draft, side: "left" | "right", railRect: Rect, railed: readonly Col[], g: GiveWay): void {
  const { state, items } = d;
  const segments: { id: string; edge: string; rect: Rect }[] = [];
  // In zone order, as each column itself shows them (start, center, end), ring by ring.
  const members = railed.flatMap((c) => zoneSorted(state, c.visible).map((id) => ({ id, c })));
  const formsById = (id: string): readonly StackForm[] => formsOf(state.items[id]!, "column");
  // An item's tile: its rail form that isn't a title (`StackForm.title`); its title, the rail form just before it.
  const tileOf = (id: string): number => tileFrom(formsById(id), 0);
  const titleOf = (id: string): number => {
    const t = tileOf(id);
    const before = formsById(id)[t - 1];
    return before && formRail(before) && before.title === true ? t - 1 : -1;
  };
  // Titles are offered while the side shows them and every member has a tile.
  const titles = railModeOf(state, side) === "titles" && members.some((m) => titleOf(m.id) >= 0) && members.every((m) => tileOf(m.id) >= 0);
  const w = railRect.width;
  /** A member with no tile is drawn as a square of the rail's width: a tile docking makes for it (not a host form). */
  const square: StackForm = { kind: "rail", main: { min: w, natural: w }, cross: { natural: w } };
  const own = (id: string): readonly StackForm[] => (tileOf(id) >= 0 ? formsById(id).slice(0, tileOf(id) + 1) : [square]);
  // (the square docking makes for a member with no tile has no rank of the host's: it counts for nothing here)
  const menuRank = railMenuRank(members.filter((m) => tileOf(m.id) >= 0).map((m) => own(m.id)));
  const spec = state.rails?.[side];
  const input: StackInput = {
    axis: "column",
    length: railRect.height,
    cross: { min: w, max: w, rail: w },
    ...(titles ? { titles: true } : {}),
    ...(spec?.menu ? { menu: spec.menu } : {}),
    items: members.map(({ id }) => {
      const it = state.items[id]!;
      const p = finite(it.priority ?? 0, 0);
      // Its rail forms, then the rail's » at its tile's level; its priority adds to every rank, the »'s too (each form
      // spread, so its level stays).
      const tile = own(id).at(-1);
      const forms = [...own(id), railMenuForm(menuRank, tile)].map((f) => (p === 0 ? f : { ...f, rank: finite(f.rank ?? 0, 0) + p }));
      const t = tileOf(id);
      const from = t < 0 ? 0 : titles && titleOf(id) >= 0 ? titleOf(id) : t;
      return { id, forms, used: finite(it.used, 0), ...(it.kept ? { kept: true } : {}), from };
    }),
  };
  // Solved afresh when a member or its column is `fresh`.
  const fresh = members.some((m) => d.fresh.has(m.id) || d.fresh.has(m.c.edge.id));
  const previous = d.previous && !fresh ? d.previous.rails[side]?.stack : undefined;
  const fit = fitStack(input, previous ? { previous } : {});
  d.inputs.rails[side] = input;
  const toStage = (r: Rect): Rect => rect(railRect.x, railRect.y + r.y, w, r.height);
  const menuRect = fit.menu ? toStage(fit.menu.rect) : null;
  const inMenu = new Set(fit.menu?.items ?? []);
  const placed = new Map(fit.items.map((p) => [p.id, p]));
  for (const { id, c } of members) {
    const it = state.items[id]!;
    const forms = formsById(id);
    const t = tileOf(id);
    const p = placed.get(id)!;
    const menu = inMenu.has(id) && menuRect !== null;
    // Always one of the host's forms: the one drawn (a member in the » reports its tile; one with no tile, its start).
    const form = t < 0 ? (forms.length === 0 ? 0 : startOf(it, forms)) : menu ? t : p.form;
    const at = menu ? menuRect : toStage(p.rect);
    const title = !menu && forms[form]?.title === true;
    items[id] = {
      rect: at,
      ...controlsOf(menu ? undefined : forms[form]),
      kind: it.kind,
      axis: "column",
      form,
      // (A member with no tile is drawn as docking's square, whatever form it reports.)
      formKind: t < 0 ? square.kind : forms[form]!.kind,
      edge: c.edge.id,
      zone: zoneOf(it),
      ...(menu ? { inMenu: true } : {}),
      rail: side,
      ...(title ? { railTitle: side } : {}),
      folded: g.auto.has(c) ? "auto" : "hand",
      foldedBy: startOf(it, forms) > 0 ? "hand" : "auto",
    };
    if (!menu) segments.push({ id, edge: c.edge.id, rect: at });
  }
  d.rails[side] = { rect: railRect, segments, menu: menuRect ? { rect: menuRect, items: fit.menu!.items } : null, stack: fit };
}
