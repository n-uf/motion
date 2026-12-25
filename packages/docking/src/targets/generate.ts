/** One generation of a drag: every target, refusal and place of the state the window shows. */
import { rect, type Rect } from "@n-uf/placement";
import { cutsByHalves } from "../aim";
import { prune } from "../changes";
import { axisOf, edgeTakes, inHiddenEdge, keepClearFor, namesZone, viewOf, withHiddenOf, zoneOf, zoneTakes } from "../helpers";
import { checkEdgeIds, parseTargetId, targetId } from "../ids";
import type { DockEdge, DockState } from "../model";
import { anchorTargets } from "./anchor";
import { clipTiles } from "./clip";
import { edgeSpec, landedLayout, solveLanded } from "./edges";
import { emit, hull } from "./emit";
import { context } from "./filter";
import { floatTarget } from "./float";
import { grabReader, withGrab, type GrabReader } from "./given-grab";
import { EDGE_KINDS, edgeKindOf } from "./kinds";
import { withMinHit } from "./min-hit";
import type { Ctx, DockDrop, DockDropOptions, DropResult, EdgeSpec, Generated, Span, Tile, TileRange } from "./model";
import { columnLines, sideBarLines } from "./lines";
import { homeRectOf, ownership } from "./ownership";
import { withRailStrips } from "./rail-strip";
import { ownColumnRun, railStops } from "./rail-stops";
import { tileEdge } from "./tile-edge";

/**
 * The edges as the tiler reads them: every real edge, then each side's column lines and rail, only for kinds the side's
 * template opens with (its start zone).
 */
function specsOf(c: Ctx, kind: string): EdgeSpec[] {
  const { state } = c;
  const specs: (EdgeSpec | null)[] = state.edges.map((edge) => edgeSpec(c, edge));
  for (const side of ["left", "right"] as const) {
    const template = state.columns?.[side];
    const rail = template && zoneTakes(template, "start", kind) && state.rails?.[side]?.accepts.includes(kind) ? railStops(c, side) : null;
    const railLands = !!rail?.slots.some((s) => s.ok);
    if (template && zoneTakes(template, "start", kind)) {
      // The rail stop keeps its place at the side's boundary only when one of its slots lands (home's counts).
      specs.push(...columnLines(c, side, railLands));
      specs.push(rail);
      // A tile of the rail held keeps its place among its own column's tiles: that column's run, tiled before the stops.
      if (rail) specs.push(ownColumnRun(c, side, rail));
    }
    const barTemplate = state.sideBars?.[side];
    if (barTemplate && edgeTakes(barTemplate, kind)) specs.push(...sideBarLines(c, side, railLands));
  }
  return specs.filter((s): s is EdgeSpec => s !== null);
}

/** What an edge's tiles cover as it tiles on its own: every tile a slot or home has, its overreach included, no refusal's. */
function aloneRects(tiles: readonly Tile[]): Rect[] {
  return tiles.filter((t) => t.kind !== "refuse" && !(t.kind === "reach" && t.of!.kind === "refuse")).map((t) => t.hit);
}

/** The stretches along an edge its slot tiles cover (home's and refusals' aside), merged where they meet. */
function alongOfSlots(s: EdgeSpec, tiles: readonly Tile[]): Span[] {
  const spans = tiles
    .filter((t) => t.kind === "slot")
    .map((t): Span => (s.vertical ? [t.hit.y, t.hit.y + t.hit.height] : [t.hit.x, t.hit.x + t.hit.width]))
    .sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const [a, b] of spans) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + 1e-6) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/**
 * The targets of the state the window shows: its hidden edges (`DockEdge.hidden`) left out, so they have no targets or
 * refusals and their items none either. A new column's id is chosen against the hidden edges too (`moveAmong`). Each
 * target's result keeps the hidden edges as they were; a target that commits nothing (home, `none`) gives back `state`
 * itself. Where a result renumbered a side's rings around them (a column made or removed beside a hidden one), its
 * layout is solved again, so it is still the result.
 *
 * Items a hidden edge lends (`DockEdge.showIn`) are dragged as items of the edge they show in. A drop that commits a move of
 * one takes it out of its hidden edge, to the drop's place; every other result gives the lent items back to their
 * hidden edges (and its layout is solved again, where they lent themselves to the result's edges in another order).
 *
 * The targets are made on the state as laid out, each item in the zone it lies in (`zoneIn`). Every result gives each
 * item its own zone back, the dragged one too unless the drop named a zone (a gap), and is solved again.
 */
export function generate(state: DockState, dragged: string, options: DockDropOptions): Generated {
  const g = generateAll(state, dragged, options);
  // Every drop says where it holds the item (`DropResult.grab`): the float and a sliding spot the grab they aimed with,
  // every other the grab in the form it lays the item in (`grabIn`, the one reading `dockDrag` makes of a held place).
  let read: GrabReader | undefined;
  const lazy: GrabReader = (layout, grab) => (read ??= grabReader(state, dragged, options))(layout, grab);
  return { ...g, targets: g.targets.map((t) => withGrab(t, lazy)), ...(g.places ? { places: g.places.map((t) => withGrab(t, lazy)) } : {}) };
}

function generateAll(state: DockState, dragged: string, options: DockDropOptions): Generated {
  checkEdgeIds(state);
  const { view: shown, lent, rezoned } = viewOf(state);
  if (shown === state) return generateShown(state, dragged, options, []);
  if (inHiddenEdge(state, dragged) && !lent.has(dragged)) return { targets: [], refusals: [], lost: [] };
  const hidden = state.edges.filter((e) => e.hidden === true);
  const g = generateShown(shown, dragged, options, hidden);
  const prev = { ...(options.previous ? { previous: options.previous } : {}), ...(options.fresh ? { fresh: options.fresh } : {}) };
  // With a `showIn`, each result is solved itself: its lent items given back, the edge they showed in maybe gone with
  // the drop, and `solve`'s notes on a `showIn` it ignores.
  const showsIn = hidden.some((e) => e.showIn !== undefined);
  const wrap = (t: DockDrop): DockDrop => ({
      ...t,
      after: (point, grab) => {
        const a = t.after(point, grab);
        const held = a.grab ? { grab: a.grab } : {};
        // Nothing committed: the state as it was, the same object.
        if (a.state === shown) return { state, layout: showsIn ? solveLanded(state, dragged, prev) : a.layout, ...held };
        // Only a drop that names a zone (a gap in a zone, or a sideBar place with a zone, of an edge/template offering
        // a choice, `namesZone`) sets the item's zone; every other move keeps its own.
        const on =
          t.place.kind === "gap"
            ? shown.edges.find((e) => t.place.kind === "gap" && e.id === t.place.edge)
            : t.place.kind === "sideBar" && t.place.zone !== undefined
              ? shown.sideBars?.[t.place.side]
              : undefined;
        const named = !!on && namesZone(on, state.items[dragged]!.kind);
        const back = withHiddenOf(state, a.state, lent, dragged, named, rezoned);
        // A safety net for the stored state: a dynamic column left empty (a hidden one whose last item a drop moved out)
        // goes, as in any change, its side's rings closed up. Lent items never sit in a dynamic column (`viewOf`).
        const restored = showsIn ? prune(back) : back;
        const ringOf = new Map(a.state.edges.map((e) => [e.id, e.ring]));
        const renumbered = restored.edges.some((e) => e.hidden !== true && ringOf.get(e.id) !== e.ring);
        // Where items lie in zones not their own, the result lays them out again from their own zones.
        const layout = renumbered || showsIn || rezoned.size > 0 ? solveLanded(restored, dragged, prev) : a.layout;
        return { state: restored, layout, ...held };
      },
    });
  return { ...g, targets: g.targets.map(wrap), ...(g.places ? { places: g.places.map(wrap) } : {}) };
}

function generateShown(state: DockState, dragged: string, options: DockDropOptions, hidden: readonly DockEdge[]): Generated {
  // A fixed item takes no gap: on an edge that `moves: "side"` it has its `side:` target and home.
  if (Object.hasOwn(state.items, dragged) && state.items[dragged]!.fixed) return anchorTargets(state, dragged, options);
  const ctx = context(state, dragged, options, hidden);
  if (!ctx) return { targets: [], refusals: [], lost: [] };
  const { c, item, prev } = ctx;
  const { now } = c;
  const live = specsOf(c, item.kind);
  // Ownership is ranked among what survives the filter: each edge tiled on its own first, an edge owning its band only
  // along its surviving slots' tiles (a refused stretch owns nothing).
  const alone = new Map(live.map((s) => [s, tileEdge(c, s, { cuts: [], bodies: [] }, [])]));
  const along = new Map(live.map((s) => [s, alongOfSlots(s, alone.get(s)!)]));
  const own = ownership(c, live, (s) => along.get(s)!, (s) => aloneRects(alone.get(s)!));
  const lost: string[] = [];
  const slides: (TileRange & { readonly edge: string })[] = [];
  const tiles: Tile[] = live.flatMap((spec) => tileEdge(c, spec, own.cutsOf(spec), lost, slides));
  // The item's own place is home's even where no edge tiles it: its » entry, or its column, which the lift deletes
  // (the whole column collapses into home).
  const ownRect = now.items[dragged];
  const homeEdge = state.edges.find((e) => e.id === ownRect?.edge);
  const homeHit = homeRectOf(c, null);
  // (On a bar or a toolbar rail whose landing cuts hand the whole own interval to other places, home's tiles are its
  // slot's stretch: no tile over its own place.)
  if (ownRect && homeEdge && homeHit && !tiles.some((t) => t.order === 0 || (t.kind === "home" && t.edge === homeEdge.id && !!t.spec?.edge && !cutsByHalves(state, t.spec.edge))))
    tiles.push({ edge: homeEdge.id, spec: null, edgeKind: edgeKindOf(state, homeEdge), vertical: axisOf(homeEdge.side) === "column", zone: zoneOf(item), order: 0, kind: "home", id: targetId({ kind: "home", item: dragged }), priority: 1, place: { kind: "home" }, hit: homeHit, keep: null });
  // The hits lie on screen: clear of the keep-clear rects of the layout seen now.
  const placed = clipTiles(tiles, own, keepClearFor(state, now, "targets"), lost);
  const { targets, refused, ownHome, lines } = emit(c, placed);
  const homeAfter = (): DropResult => ({ state, layout: landedLayout(state, now, dragged, c.prev) });

  if (state.floatKinds.includes(item.kind)) {
    targets.push(floatTarget(c, item, prev, options, stageOf(state)));
  }

  // Filter (iv): `blocked` rects take the pointer and commit nothing.
  (state.blocked ?? []).forEach((b, i) => {
    targets.push({ id: targetId({ kind: "none", index: i }), priority: 1, hit: rect(b.x, b.y, b.width, b.height), item: dragged, place: { kind: "none" }, after: homeAfter });
  });

  // `home:<id>`, for hosts that read it: over the item's own rect, inside home's tile (all of it when no slot names it).
  // A new column holding the item alone where its own column is (a column line beside it, as the lift counts rings) is
  // the same move as home: its pieces are home's, under home's id, never a target of their own (a sliver beside home).
  const sameAsHome = targets.filter((t) => t.place.kind === "home" && (parseTargetId(t.id)?.kind === "column" || parseTargetId(t.id)?.kind === "sideBar"));
  const homePieces = sameAsHome.flatMap((t) => t.hits ?? [t.hit]);
  if (sameAsHome.length) targets.splice(0, targets.length, ...targets.filter((t) => !sameAsHome.includes(t)));
  // They join home's slot where one is home (a gap of its edge), else `home:<id>`.
  const homeSlot = targets.findIndex((t) => t.place.kind === "home");
  if (homeSlot >= 0 && homePieces.length) {
    const t = targets[homeSlot]!;
    targets[homeSlot] = { ...t, hits: [...(t.hits ?? [t.hit]), ...homePieces] };
  }
  if (ownRect && !ownRect.floating) {
    const hit = ownHome ?? ownRect.rect;
    const pieces = homeSlot < 0 && homePieces.length ? { hits: [hit, ...homePieces] } : {};
    targets.push({ id: targetId({ kind: "home", item: dragged }), priority: 1, hit, ...pieces, item: dragged, place: { kind: "home" }, after: homeAfter });
  }
  // A slot is lost only where no target carries its id (two lines of one move, about the item's own column, are one).
  const lostIds = [...new Set(lost)].filter((id) => !targets.some((t) => t.id === id));
  // The kind's rail drop strips (`DockState.railDrop`), laid over the rest: each owns its rect.
  const layered = withRailStrips(c, targets, refused);
  // Every target keeps a reachable minimum where the space beside it can be spared (`EDGE_KINDS[kind].minHit`).
  // A target's zone: its tiles with its edge tiled on its own (before any other edge owns a part), its overreach
  // included. It grows to its minimum only inside that.
  const zones = new Map<string, Rect[]>();
  for (const t of [...alone.values()].flat()) if (t.kind !== "refuse" && t.id) zones.set(t.id, [...(zones.get(t.id) ?? []), t.hit]);
  // A refusal holds only points strictly inside the stage: its edge belongs to the targets drawn against it.
  const bounds = stageOf(state);
  // A room's hold (`roomHit`) holds the target's hit as it ends up, its minimum included.
  const held = withMinHit(c, layered.targets, layered.refusals, zones).map((t) => (t.roomHit && t.slot ? { ...t, roomHit: hull(t.hit, t.slot) } : t));
  // The places a drop lands that the pointer never reaches (a slot the aim cuts leave no stretch: another landing is
  // nearer every pointer): no target, but a stop all the same (`stops`), at its landing. On a bar or a toolbar rail,
  // every place that fits in the room: one whose stretch clipping left under a pixel too.
  const lostSet = new Set(lostIds);
  const places: DockDrop[] = live
    .flatMap((spec) =>
      spec.slots
        .filter((s) => lostSet.has(s.id) && s.ok && !s.home && s.place.kind === "gap" && !!s.result.layout.items[dragged])
        .map((s): DockDrop => {
          const landed = s.result.layout.items[dragged]!.rect;
          return { id: s.id, priority: EDGE_KINDS[spec.kind].priority, hit: landed, slot: landed, marker: spec.marker(s), item: dragged, place: s.place, after: () => s.result };
        }),
    )
    .filter((t, i, all) => all.findIndex((x) => x.id === t.id) === i);
  return { targets: held, refusals: layered.refusals.map((r) => ({ ...r, bounds })), lost: lostIds, zones, slides, lines, ...(places.length ? { places } : {}) };
}

/** The stage as a plain rect (a target's or a refusal's `bounds`). */
const stageOf = (state: DockState): Rect => rect(state.stage.x, state.stage.y, state.stage.width, state.stage.height);
