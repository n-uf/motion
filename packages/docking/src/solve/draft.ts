/**
 * The layout as `solve` builds it, phase by phase: who owns which item, the notes, and every item and edge drawn so
 * far. `emit` draws one solved edge into it: its items placed by zone, their shapes, its notes and its edge layout.
 */
import { EPS, rect, type Rect } from "@n-uf/placement";
import { formMain, formMenu, itemSteps, wrapLines, type StackFit, type StackForm, type StackInput } from "@n-uf/placement/stack";
import { axisOf, controlsOf, foldedByOf, formsOf, growsOnBar, zoneOf } from "../helpers";
import type { DockEdge, DockState, DockEdgeLayout, DockItemLayout, DockLayout, DockNote, DockRailLayout, SolveOptions, Zone } from "../model";
import type { EdgeSolve } from "./edge";
import { cutOrder, finite, px } from "./order";

/** What each edge's and each side rail's stack in the layout was fitted from, by edge id and by side. */
export interface StackInputs {
  readonly edges: Record<string, StackInput>;
  readonly rails: Partial<Record<"left" | "right", StackInput>>;
}

export interface Draft {
  /** The state as solved: an item that has just opened counts as the newest. */
  readonly state: DockState;
  readonly previous: DockLayout | undefined;
  /** Items docked now that were closed or absent in `previous`. */
  readonly opened: ReadonlySet<string>;
  /** `SolveOptions.fresh`. */
  readonly fresh: ReadonlySet<string>;
  /** The edges in cut order. */
  readonly order: readonly DockEdge[];
  /** Each edge's items, the first place in cut order winning. */
  readonly owned: ReadonlyMap<DockEdge, string[]>;
  /** Claims an item for one place: false (with a note) when it is unknown or placed already. */
  readonly claim: (id: string) => boolean;
  /** The edge's layout before, or none when it (or an item in it) is `fresh`. */
  readonly prevEdge: (edge: DockEdge) => DockEdgeLayout | undefined;
  readonly notes: DockNote[];
  readonly items: Record<string, DockItemLayout>;
  readonly edges: Record<string, DockEdgeLayout>;
  readonly rails: Partial<Record<"left" | "right", DockRailLayout>>;
  readonly railPlaces: Partial<Record<"left" | "right", Rect>>;
  /** Written beside each edge and rail laid. */
  readonly inputs: StackInputs;
  columnRoom?: boolean;
  /**
   * With a chrome floor (`contentMin.chromeWidth`): how much of the content's width the toolbar edges take within their
   * allowance (`contentMin.width` less the floor, at most). `columnRoom` and `content-narrow` don't count it against
   * the content: a toolbar rail never flips a host to its narrow layout.
   */
  chromeAllowance?: number;
  /** Height give-way: the most a top or bottom bar that gives way may be across, by edge id. */
  readonly caps: ReadonlyMap<string, number>;
}

/**
 * A new draft of `given`: an item docked now that was closed or absent in `previous` counts as the newest. `caps` are
 * height give-way's caps on bars, by edge id.
 */
export function createDraft(given: DockState, options: SolveOptions, caps: ReadonlyMap<string, number> = new Map()): Draft {
  const previous = options.previous;
  // Under `previous`, an item docked now that was closed or absent then has just opened: it counts as the newest, so it
  // keeps its largest form while it fits and the others give way by the usual rules.
  const opened = new Set<string>();
  if (previous) {
    for (const e of given.edges) {
      for (const id of e.items) {
        const it = Object.hasOwn(given.items, id) ? given.items[id] : undefined;
        const was = previous.items[id];
        if (it && !it.closed && !it.fixed && (!was || was.closed)) opened.add(id);
      }
    }
  }
  // A closed item is not a removed one. One that opens into an edge where items stayed open is a request to show it: it
  // counts as the newest there. One that opens into an edge whose items were all closed comes back as it was, with its
  // age (its edge's give-way, kept while it was closed, applies again). Opened together, the newest keep their order
  // among themselves, the one used longer ago still the older.
  const stayedOpen = (e: DockState["edges"][number]): boolean => e.items.some((id) => !opened.has(id) && Object.hasOwn(given.items, id) && !given.items[id]!.closed && !given.items[id]!.fixed);
  const newest = Object.values(given.items).reduce((m, it) => Math.max(m, finite(it.used, 0)), 0) + 1;
  const byAge = [...opened]
    .filter((id) => given.edges.some((e) => e.items.includes(id) && stayedOpen(e)))
    .sort((a, b) => finite(given.items[a]!.used, 0) - finite(given.items[b]!.used, 0) || (a < b ? -1 : 1));
  const state: DockState = byAge.length === 0 ? given : { ...given, items: { ...given.items, ...Object.fromEntries(byAge.map((id, k) => [id, { ...given.items[id]!, used: newest + k }])) } };
  // `fresh` edges, and edges holding a `fresh` item, are solved without `previous`.
  const fresh = new Set(options.fresh ?? []);
  const prevEdge = (edge: DockEdge): DockEdgeLayout | undefined => (!previous || fresh.has(edge.id) || edge.items.some((id) => fresh.has(id)) ? undefined : previous.edges[edge.id]);
  const notes: DockNote[] = [];
  const order = cutOrder(state.edges);
  // Who is where: the first place in cut order wins (edges before floats).
  const claimed = new Set<string>();
  const claim = (id: string): boolean => {
    if (!Object.hasOwn(state.items, id)) {
      notes.push({ code: "unknown-item", id });
      return false;
    }
    if (claimed.has(id)) {
      notes.push({ code: "twice", id });
      return false;
    }
    claimed.add(id);
    return true;
  };
  const owned = new Map<DockEdge, string[]>();
  for (const e of order) owned.set(e, e.items.filter(claim));
  return { state, previous, opened, fresh, order, owned, claim, prevEdge, notes, items: {}, edges: {}, rails: {}, railPlaces: {}, inputs: { edges: {}, rails: {} }, caps };
}

/**
 * What a drawn item reports of its shape: a `wrap` form's rows (word indexes per row, at the edge's cross size `cross`)
 * and its grip (the lead cell at the start of row one); a form with `grip` (an icons strip) its grip at its start along
 * the axis (a horizontal strip on top in a column).
 */
export function shapeOf(f: StackForm | undefined, r: Rect, axis: "column" | "row", cross: number): { rows?: number[][]; grip?: Rect } {
  if (!f) return {};
  if (f.wrap) {
    const lead = Math.max(0, finite(f.wrap.lead ?? 0, 0));
    const row = Math.max(0, finite(f.wrap.row, 0));
    return { rows: wrapLines(f.wrap, cross).lines, grip: rect(r.x, r.y, lead, Math.min(row, r.height)) };
  }
  const g = typeof f.grip === "number" && Number.isFinite(f.grip) && f.grip > 0 ? f.grip : 0;
  if (!g) return {};
  return { grip: axis === "column" ? rect(r.x, r.y, r.width, Math.min(g, r.height)) : rect(r.x, r.y, Math.min(g, r.width), r.height) };
}

/**
 * The fit with zones packed: when the drawn items leave spare length, start items pack from the start, end items from
 * the end (before the » entry), center items centered between; on a bar, the free stretches go to its movable growers.
 * Returns the main-axis start and length per id.
 */
function zoneStarts(state: DockState, edge: DockEdge, fit: StackFit, input: StackInput): { starts: Map<string, number>; lengths: Map<string, number> } {
  const column = fit.axis === "column";
  const at = (r: Rect): number => (column ? r.y : r.x);
  const out = new Map<string, number>();
  const lengths = new Map<string, number>();
  const drawn = fit.items.filter((p) => !fit.menu?.items.includes(p.id));
  for (const p of drawn) {
    out.set(p.id, at(p.rect));
    lengths.set(p.id, column ? p.rect.height : p.rect.width);
  }
  const len = (p: { id: string }): number => lengths.get(p.id)!;
  const gap = px(input.gap);
  const start = px(input.pad?.start);
  const end = px(input.pad?.end);
  const menu = fit.menu ? (column ? fit.menu.rect.height : fit.menu.rect.width) + (drawn.length > 0 ? gap : 0) : 0;
  const zone = (z: Zone) => drawn.filter((p) => zoneOf(state.items[p.id]) === z);
  const s = zone("start");
  const c = zone("center");
  const e = zone("end");
  /**
   * A bar's title (a fixed item that takes no steps and grows, in the start zone): the zones are laid with it at its natural length, so
   * a toolbar right after it sits right after its natural rect (leading), and the title then takes the room up to the
   * next item only when nothing follows it in its zone.
   */
  const title = column
    ? undefined
    : s.find((p) => {
        const it = state.items[p.id]!;
        const f = formsOf(it, "row")[p.form];
        return !itemSteps(it) && f?.main.grows && len(p) > formMain(f, "natural", fit.cross) + EPS;
      });
  if (title) lengths.set(title.id, formMain(formsOf(state.items[title.id]!, "row")[title.form]!, "natural", fit.cross));
  /**
   * A bar's movable growers (`growsOnBar`): the zones are laid with every growing item at its natural length, then each
   * stretch left free goes to the movable growers in the zones beside it (their growth from the fit their shares), so a
   * grower takes its bar's free span and a centered item stays centered. A fixed grower keeps its natural length then.
   */
  const growers = drawn.filter((p) => growsOnBar(state, edge, p.id, p.form));
  const growth = new Map<string, number>();
  if (growers.length > 0) {
    for (const p of drawn) {
      const f = formsOf(state.items[p.id]!, column ? "column" : "row")[p.form];
      if (!f || formMenu(f) || f.main.grows !== true) continue;
      const n = formMain(f, "natural", fit.cross);
      if (len(p) > n + EPS) {
        growth.set(p.id, len(p) - n);
        lengths.set(p.id, n);
      }
    }
  }
  const used = drawn.reduce((sum, p) => sum + len(p), 0) + Math.max(0, drawn.length - 1) * gap;
  const spare = fit.length - start - end - menu - used;
  if (spare <= EPS) return { starts: out, lengths };
  // The free space items keep on their zone's open side (`DockItem.space`: before a start item, after an end item),
  // out of the spare length; when they ask for more than there is, each gets its share.
  const spaceOf = (p: { id: string }): number => {
    const v = state.items[p.id]?.space;
    return Number.isFinite(v) && v! > 0 ? v! : 0;
  };
  const spacing = new Set([...s, ...e].map((p) => p.id));
  const asked = [...s, ...e].reduce((sum, p) => sum + spaceOf(p), 0);
  const share = asked > spare ? spare / asked : 1;
  // A center item keeps no space: it is centered.
  const room = (p: { id: string }): number => (spacing.has(p.id) ? spaceOf(p) * share : 0);
  const total = (ps: readonly { id: string }[]): number => ps.reduce((sum, p) => sum + len(p), 0) + Math.max(0, ps.length - 1) * gap;
  const lay = (ps: readonly { id: string }[], from: number, lead: boolean): void => {
    let x = from;
    for (const p of ps) {
      if (lead) x += room(p);
      out.set(p.id, x);
      x += len(p) + gap + (lead ? 0 : room(p));
    }
  };
  const spaced = (ps: readonly { id: string }[]): number => total(ps) + ps.reduce((sum, p) => sum + room(p), 0);
  const barEnd = fit.length - end - menu;
  /** Lays the three zones at the lengths now set; returns each non-empty zone's span along the edge, in order. */
  const layZones = (centerAt?: number): { ps: readonly { id: string }[]; a: number; b: number }[] => {
    lay(s, start, true);
    const endStart = barEnd - spaced(e);
    lay(e, endStart, false);
    const lo = start + spaced(s) + (s.length > 0 ? gap : 0);
    const hi = endStart - (e.length > 0 ? gap : 0);
    // Centered on the edge's middle (so a centered readout stays put while the other zones change), kept between them; in
    // a title bar, where the middle isn't clear of the title and the trailing items, centered in the free span instead.
    const mid = (fit.length - total(c)) / 2;
    const clear = mid >= lo - EPS && mid + total(c) <= hi + EPS;
    const cAt = centerAt ?? (title && !clear ? Math.max(lo, (lo + hi - total(c)) / 2) : Math.max(lo, Math.min(mid, hi - total(c))));
    lay(c, cAt, false);
    const spans = [
      { ps: s, a: start, b: start + spaced(s) },
      { ps: c, a: cAt, b: cAt + total(c) },
      { ps: e, a: endStart, b: endStart + spaced(e) },
    ];
    return spans.filter((z) => z.ps.length > 0);
  };
  const spans = layZones();
  if (growers.length > 0) {
    // Each free stretch (before the first zone, between two, after the last) goes to the movable growers beside it.
    const mine = new Set(growers.map((p) => p.id));
    const add = new Map<string, number>();
    const give = (free: number, beside: readonly { id: string }[]): void => {
      const takers = beside.filter((p) => mine.has(p.id));
      if (free <= EPS || takers.length === 0) return;
      const weights = takers.map((p) => growth.get(p.id) ?? 0);
      const sum = weights.reduce((t, w) => t + w, 0);
      takers.forEach((p, k) => add.set(p.id, (add.get(p.id) ?? 0) + free * (sum > EPS ? weights[k]! / sum : 1 / takers.length)));
    };
    give(spans[0]!.a - start, spans[0]!.ps);
    for (let k = 0; k + 1 < spans.length; k++) give(spans[k + 1]!.a - spans[k]!.b - gap, [...spans[k]!.ps, ...spans[k + 1]!.ps]);
    give(barEnd - spans[spans.length - 1]!.b, spans[spans.length - 1]!.ps);
    if (add.size > 0) {
      for (const [id, v] of add) lengths.set(id, lengths.get(id)! + v);
      // The center zone keeps its place unless a grower in it took the stretches beside it (it then fills them).
      const middle = spans.find((z) => z.ps === c);
      layZones(middle && !c.some((p) => add.has(p.id)) ? middle.a : undefined);
    }
  }
  if (title && s[s.length - 1] === title) {
    // Nothing after the title in its zone: it grows into the room up to the next item.
    const next = [...c, ...e].map((p) => out.get(p.id)!);
    const until = next.length ? Math.min(...next) - gap : fit.length - end - menu;
    lengths.set(title.id, Math.max(len(title), until - out.get(title.id)!));
  }
  return { starts: out, lengths };
}

/** Draws an edge's stack at `r` (its stage rect): its items, notes and edge layout. */
export function emit(d: Draft, edge: DockEdge, r: Rect, solved: EdgeSolve, extra: Partial<DockEdgeLayout> = {}): void {
  const { state, notes, items, edges } = d;
  const column = axisOf(edge.side) === "column";
  const { stack } = solved;
  const thick = column ? r.width : r.height;
  const { starts, lengths } = zoneStarts(state, edge, stack, solved.input);
  const toStage = (l: Rect, id?: string): Rect => {
    const s = id !== undefined ? starts.get(id) : undefined;
    const n = id !== undefined ? lengths.get(id) : undefined;
    const x = column ? l.x : (s ?? l.x);
    const y = column ? (s ?? l.y) : l.y;
    return rect(r.x + x, r.y + y, column ? l.width : (n ?? l.width), column ? (n ?? l.height) : l.height);
  };
  const tabs = new Set(solved.tabs);
  for (const id of solved.leftOut ?? []) notes.push({ code: "no-vertical-form", edge: edge.id, id });
  for (const id of solved.leftOutIcons ?? []) notes.push({ code: "no-icons-form", edge: edge.id, id });
  for (const p of stack.items) {
    const it = state.items[p.id]!;
    const inMenu = !!stack.menu?.items.includes(p.id);
    const drawnRect = toStage(p.rect, inMenu ? undefined : p.id);
    // Always one of the host's forms: a panel past its tile in a column drawn as a rail lies in the », at its tile.
    const tile = solved.railTiles?.get(p.id);
    const past = tile !== undefined && p.form > tile;
    const form = past ? tile : p.form;
    const f = formsOf(it, column ? "column" : "row")[form];
    const shape = inMenu ? {} : shapeOf(f, drawnRect, column ? "column" : "row", stack.cross);
    const foldedBy = foldedByOf(it, formsOf(it, column ? "column" : "row"), form, solved.starts.get(p.id), edge);
    items[p.id] = {
      ...shape,
      ...controlsOf(inMenu ? undefined : f),
      rect: drawnRect,
      kind: it.kind,
      axis: column ? "column" : "row",
      form,
      formKind: past && f ? f.kind : p.kind,
      edge: edge.id,
      zone: zoneOf(it),
      ...(inMenu ? { inMenu: true } : {}),
      ...(tabs.has(p.id) ? { tab: true } : {}),
      ...(tabs.has(p.id) && f?.title === true && (edge.side === "left" || edge.side === "right") ? { railTitle: edge.side } : {}),
      ...(solved.closedTabs.has(p.id) ? { closed: true } : {}),
      ...(foldedBy ? { foldedBy } : {}),
      ...(it.fixed ? { fixed: true } : {}),
    };
  }
  for (const n of stack.notes) notes.push({ edge: edge.id, ...n });
  d.inputs.edges[edge.id] = solved.input;
  edges[edge.id] = {
    side: edge.side,
    ring: finite(edge.ring, 0),
    rect: r,
    cross: thick,
    menu: stack.menu ? { rect: toStage(stack.menu.rect), items: stack.menu.items } : null,
    // The stack's items are in zone order, the order `emit` drew them in.
    items: stack.items.map((p) => p.id),
    tabs: solved.tabs,
    stack,
    free: solved.free,
    ...extra,
  };
}
