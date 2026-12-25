/** One drag's base: every place `targets()` offers as a raw spot, the free stretches' spots, and the lanes they make as seen. */
import { EPS, type Axis, type Rect } from "@n-uf/placement";
import { SNAP_DISTANCE, SPOT_PITCH, cutsByHalves } from "../aim";
import { liftItem } from "../changes";
import { grabOf, grabResolver, readerOf, sizeOf } from "../grab";
import { axisOf, floatRegion, keepClearFor } from "../helpers";
import { parseTargetId } from "../ids";
import type { DockState } from "../model";
import { neighbors } from "../slide";
import { solve } from "../solve";
import { landedLayout, liftIn, soundness, targetsAndRefusals, vanishedSideBarLine, withGrab, type DropResult } from "../targets";
import { ORIGIN, nonNeg, type Base, type Held, type Marking, type Raw } from "./base";
import { newColumnsGiveWay } from "./drawn";
import { laneFrom } from "./lane";
import { settle } from "./settle";
import { buildVirtualSideBarSpots } from "./side-bars";
import { slidingSpots } from "./sliding";
import { pitchedSpots, takeoverSpots } from "./stretches";
import type { DockLane, DockLaneOptions } from "./types";
import { columnLaneId, laneRectOver, lessClosedBands, lessZones, lineZone, sideBarLaneId, sideBarZone } from "./zones";

export function build(state: DockState, dragged: string, options: DockLaneOptions): Base {
  const seen = solve(state, options.previous ? { previous: options.previous } : {});
  const { targets: ts, refusals: rs, places, lines } = targetsAndRefusals(state, dragged, options);
  const { own, lift } = liftIn(state, seen, dragged, options.previous ? { previous: options.previous } : {});
  const ownEdge = own && !own.floating && !own.inMenu ? own.edge : undefined;
  const pitch = options.pitch === undefined ? SPOT_PITCH : options.pitch;
  // The grab as one function over the lift (`grabOf`): what every sliding spot, cut and held frame reads, and the grab
  // every spot's drop gives (`DropResult.grab`, as `dockDrag`'s held place does).
  const grab = grabOf(lift, options.grab, options.onGrabNote);
  const raws: Raw[] = [];
  // Every spot's drop says where it holds the item (`DropResult.grab`): the targets' already do, the spots made here are
  // given it as they are made.
  const reads = readerOf(lift, grab, dragged, options);
  const given = (rs: readonly Raw[]): Raw[] => rs.map((r) => ({ ...r, target: withGrab(r.target, reads) }));
  const axisOfEdge = (id: string): Axis => {
    const e = state.edges.find((x) => x.id === id);
    return e && axisOf(e.side) === "column" ? "y" : "x";
  };
  // The layout as seen with the held item lifted: solved once per lift, read by every stretch and by the marks.
  const restState = liftItem(state, dragged);
  const lifted = solve(restState, options.previous ? { previous: options.previous } : {});
  const prev = options.previous ? { previous: options.previous } : {};
  const sample = pitch > 0 ? pitch : SPOT_PITCH;
  const snapDistance = Number.isFinite(options.snapDistance) && options.snapDistance! >= 0 ? options.snapDistance! : SNAP_DISTANCE;
  const grabs = grabResolver(lift, options.grab);
  const sound = soundness(state, lifted, dragged);
  // If the dragged item was the sole item in a dynamic side bar (pruned from `rest`), build its sliding/pitched
  // boundary lane when `to - from >= STEP` so sliding along its own seam stays live with zero duplicate home lane.
  const vanishedBar = vanishedSideBarLine(state, restState, seen, dragged);
  let vanishedSliding = false;
  if (vanishedBar && own) {
    const homeTarget = ts.find((t) => t.place.kind === "home");
    if (homeTarget) {
      const laneId = sideBarLaneId(vanishedBar.line, `sideBar:${vanishedBar.side}:${vanishedBar.ring}`);
      const probeResult: DropResult = { state, layout: landedLayout(state, seen, dragged, prev) };
      const builtBar = buildVirtualSideBarSpots({
        state,
        dragged,
        options,
        seen,
        prev,
        sound,
        sample,
        snapDistance,
        grabs,
        own,
        side: vanishedBar.side,
        ring: vanishedBar.ring,
        line: vanishedBar.line,
        laneId,
        hitRect: vanishedBar.rect,
        baseTarget: homeTarget,
        probeResult,
        isVanishedHome: true,
      });
      if (builtBar) {
        raws.push(...given(builtBar));
        vanishedSliding = true;
      }
    }
  }
  // Every place the item lands: the targets and the places no tile reaches (`stops`), which the cuts below may leave
  // no stretch either, as one rule (`aimCut`), but which still lie in the lane and draw their marks.
  for (const t of [...ts, ...places]) {
    if (t.free) continue;
    const p = t.place;
    if (p.kind === "gap" || (p.kind === "home" && ownEdge)) {
      if (p.kind === "home" && vanishedSliding) continue;
      const edge = p.kind === "gap" ? p.edge : ownEdge!;
      const axis = axisOfEdge(edge);
      const layout = p.kind === "home" ? seen : t.after(ORIGIN).layout;
      const landing = p.kind === "home" ? own!.rect : layout.items[dragged]?.rect;
      if (!landing) continue;
      const zone = p.kind === "gap" ? p.zone : (own?.zone ?? "start");
      const n = neighbors(layout, edge, dragged, axis);
      const id = n.before === "^" && n.next === "$" ? `${edge}/${zone}` : `${edge}/${zone}/${n.before}|${n.next}`;
      raws.push({ lane: edge, edge, axis, id, ...n, landing, layout, target: t, hit: t.hit, ...(p.kind === "home" ? { home: true as const } : {}) });
    } else if (p.kind === "sideBar") {
      const probeResult = t.after(ORIGIN);
      const line = lines.get(t.id) ?? { side: p.side, column: null, of: null };
      const laneId = sideBarLaneId(line, t.id);
      const builtBar = buildVirtualSideBarSpots({
        state,
        dragged,
        options,
        seen,
        prev,
        sound,
        sample,
        snapDistance,
        grabs,
        own,
        side: p.side,
        ring: p.ring,
        line,
        laneId,
        hitRect: t.hit,
        ...(t.hits ? { hitPieces: t.hits } : {}),
        baseTarget: t,
        probeResult,
        isVanishedHome: false,
      });
      // (Alone at its line it is the target itself.)
      if (builtBar) raws.push(...(builtBar[0]?.target === t ? builtBar : given(builtBar)));
    } else if (p.kind === "column" || p.kind === "rail") {
      const layout = t.after(ORIGIN).layout;
      const landing = layout.items[dragged]?.rect;
      if (!landing) continue;
      const line = p.kind === "column" ? lines.get(t.id) : undefined;
      const lane = p.kind === "column" ? columnLaneId(line, t.id) : `rail:${p.side}`;
      // A rail drop strip's lane is the strip at the window's side (`railStripWidth`), even where a column lies there:
      // never its hit band or its landing (the column drawn as a rail), so a plain drop in that column goes by halves.
      const strip = p.kind === "rail" && t.strip ? t.strip : undefined;
      raws.push({ lane, edge: null, axis: "y", id: `${lane}/${p.kind === "rail" ? "end" : "line"}`, before: "^", next: "$", landing, layout, target: t, hit: strip ?? t.hit, ...(strip ? { strip: true as const } : {}), ...(line ? { line } : {}) });
    }
  }
  // A bar's free stretches: one sliding spot each, which takes over the docks landing inside it; else spots at `pitch`,
  // each a dock keeping `space` (`DockItem.space`).
  if (options.stretchPositions !== "pitched") {
    const { spots, absorbed } = slidingSpots(state, dragged, options, seen, lifted, raws, sample, grabs);
    for (let i = raws.length - 1; i >= 0; i--) if (absorbed.has(raws[i]!)) raws.splice(i, 1);
    raws.push(...given(spots));
  } else if (pitch > 0) raws.push(...given(pitchedSpots(state, dragged, options, seen, lifted, raws, pitch)));
  // Over a neighbor itself, the item takes its place and the neighbor gives way, in either mode (`takeoverSpots`).
  raws.push(...given(takeoverSpots(state, dragged, options, seen, lifted, raws, sample)));
  const byLane = new Map<string, Raw[]>();
  for (const r of raws) byLane.set(r.lane, [...(byLane.get(r.lane) ?? []), r]);
  // Panel columns take a panel by halves of the panels drawn; bars and toolbar rails by the gap between landings.
  const halves = new Set(state.edges.filter((e) => cutsByHalves(state, e)).map((e) => e.id));
  const marking: Marking = {
    pitch,
    gap: (edge) => nonNeg(state.edges.find((e) => e.id === edge)?.gap),
    crossing: (edge, over) => state.edges.filter((e) => e.id !== edge && byLane.has(e.id) && (over.edges[e.id]?.cross ?? 0) > EPS && axisOfEdge(e.id) !== axisOfEdge(edge)).map((e) => over.edges[e.id]!.rect),
  };
  // Where the pointer holds the item along each spot's lane: the grab in the form of each of its end landings (the
  // twin of a press point: along the item's own length its share, across it the middle). Read once per raw spot.
  const heldAt = new WeakMap<Raw, readonly [number, number]>();
  const held: Held = (r, end) => {
    let both = heldAt.get(r);
    if (!both) {
      const laid = r.layout.items[dragged];
      const at = (x: Rect): number => grab(laid ? { ...laid, rect: x } : undefined, sizeOf(x), "lane")[r.axis];
      heldAt.set(r, (both = [at(r.slide?.first ?? r.landing), at(r.slide?.last ?? r.landing)]));
    }
    return both[end ? 1 : 0];
  };
  const built = [...byLane].map(([id, list]) => laneFrom(id, list, seen, seen, dragged, rs, halves.has(id), held, marking)).filter((l): l is DockLane => !!l);
  // Each lane's marks as seen: the window as seen is one layout (`marksIn`'s rule over it), the held item drawn nowhere.
  // `dockDrag`'s rest reads these.
  // Marks lie in the lane's rect as drawn (a new column's band, not its hit rect: `newColumnHit`).
  const settled = newColumnsGiveWay(built.map((l) => settle(l, seen, state, dragged, built, options.emptyLanes, laneRectOver(byLane.get(l.id)!, seen, marking).rect)), (l) => l.id, state);
  // A new-column line or virtual side-bar boundary beside a seen column owns its zone, as a drawn rail owns its rect:
  // a column's lane is not hit inside it. A side's one line cuts nothing: it is hit over its box (`newColumnHit`), and
  // the lane of a column there that draws nothing keeps its rect whole; the line is not hit over that column's band
  // (`lessClosedBands`), so a drop there goes into that column at every pace.
  const colZones = settled.flatMap((l) => {
    const list = byLane.get(l.id);
    const first = list?.[0];
    return first?.target.place.kind === "column" && first.line?.column !== null ? lineZone(list!, seen, l.rect) : [];
  });
  const sideBarZones = settled.flatMap((l) => {
    const list = byLane.get(l.id);
    return list?.[0]?.sideBar && list[0].sideBar.column !== null && !list[0].home ? sideBarZone(list, seen, l.rect) : [];
  });
  const zones = [...colZones, ...sideBarZones];
  const laneList = lessClosedBands(
    settled.map((l) => (halves.has(l.id) ? lessZones(l, zones) : l)),
    byLane,
    state,
    seen,
  );
  const onLanes = new Set(laneList.map((l) => l.id));
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- guard for a rail entry left undefined in a layout built by JavaScript callers
  const rails = Object.values(seen.rails).flatMap((r) => (r && r.rect.width > EPS && r.rect.height > EPS ? [r.rect] : []));
  const blocked = [
    ...Object.values(seen.edges).filter((e) => e.cross > EPS).map((e) => e.rect),
    ...Object.entries(seen.items).filter(([id, it]) => id !== dragged && !it.floating && !it.inMenu).map(([, it]) => it.rect),
    ...keepClearFor(state, seen, "targets"),
    ...rails,
    // A held tile's own rail: every stop is home's in `targets()`, with the new-column lines about its folded column
    // joined to it (the strip beside the rail). A home place takes no float, so it is blocked as `targets()` has it.
    ...(own?.rail ? ts.filter((t) => t.place.kind === "home" && parseTargetId(t.id)?.kind === "rail").flatMap((t) => t.hits ?? [t.hit]) : []),
    // Spots where a release cancels (`DockState.blocked`): no float lands there.
    ...(state.blocked ?? []),
  ];
  return {
    raws: byLane,
    lanes: laneList,
    seen,
    refusals: rs,
    halves,
    grab,
    held,
    marking,
    regions: {
      refused: rs.filter((f) => !onLanes.has(f.edge)).flatMap((f) => f.hits ?? [f.hit]),
      content: floatRegion(state, dragged),
      blocked,
      stage: state.stage,
      floatRegion: floatRegion(state, dragged),
      // (The held size: a squeezed item is held at the length it lands at, `liftIn`'s lift.)
      item: lift.own ? { width: lift.own.width, height: lift.own.height } : own ? { width: own.rect.width, height: own.rect.height } : { width: 0, height: 0 },
      float: ts.find((t) => t.free) ?? null,
      refusals: rs,
    },
  };
}
