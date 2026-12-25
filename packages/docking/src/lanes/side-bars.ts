/** The spots of a new side bar's line: one sliding along the bar it opens, spots at a pitch, or one alone. */
import { EPS, clamp, rect, type Point, type Rect } from "@n-uf/placement";
import { SPOT_PITCH, rangeTries } from "../aim";
import { markUsed, moveAmong, prune, type SideBarPlace } from "../changes";
import { aimOnce, sizeOf, type DockGrab, type Grab } from "../grab";
import { namesZone, viewOf, withHiddenOf, zoneTakes } from "../helpers";
import type { DockItemLayout, DockLayout, DockState } from "../model";
import { landedLayout, solveLanded, type ColumnLine, type DockDrop, type DropResult } from "../targets";
import { STEP, nonNeg, type Raw } from "./base";
import { makeGrabMemo, slideStartAt } from "./sliding";
import type { DockLaneOptions } from "./types";

/**
 * Builds sliding, pitched, or single-spot `Raw` entries for a virtual vertical side-bar boundary (`sideBarLine`),
 * including a vanished sole-item dynamic side bar (where `isVanishedHome` keeps lift `y0` as the `home` snap point
 * when `to - from >= STEP`, and returns `null` when `to - from < STEP` so `sameAsHome` keeps fixed `home`).
 */
export function buildVirtualSideBarSpots(args: {
  readonly state: DockState;
  readonly dragged: string;
  readonly options: DockLaneOptions;
  readonly seen: DockLayout;
  readonly prev: { readonly previous?: DockLayout };
  readonly sound: (after: DockLayout) => boolean;
  readonly sample: number;
  readonly snapDistance: number;
  readonly grabs: (grab: DockGrab | undefined) => Grab;
  readonly own: DockItemLayout | undefined;
  readonly side: "left" | "right";
  readonly ring: number;
  readonly line: ColumnLine;
  readonly laneId: string;
  readonly hitRect: Rect;
  readonly hitPieces?: readonly Rect[];
  readonly baseTarget: DockDrop;
  readonly probeResult: DropResult;
  readonly isVanishedHome: boolean;
}): Raw[] | null {
  const { state, dragged, options, seen, prev, sound, sample, snapDistance, grabs, own, side, ring, line, laneId, hitRect, hitPieces, baseTarget, probeResult, isVanishedHome } = args;
  const template = state.sideBars?.[side];
  const item = state.items[dragged];
  const probeMe = probeResult.layout.items[dragged];
  const probeEdge = probeMe?.edge ? probeResult.layout.edges[probeMe.edge] : undefined;
  if (!template || !item || !probeMe || !probeEdge || probeEdge.cross <= EPS) return null;
  const barRect = probeEdge.rect;
  const h = probeMe.rect.height;
  const sideBarMeta = { side, column: line.column, rect: barRect, gap: nonNeg(template.gap), ...(isVanishedHome && probeMe.edge ? { homeEdge: probeMe.edge } : {}) };
  const padStart = nonNeg(template.pad?.start);
  const padEnd = nonNeg(template.pad?.end);
  const a = barRect.y + padStart;
  const b = barRect.y + barRect.height - padEnd;
  const middle = barRect.y + barRect.height / 2;
  const zones = (["start", "end"] as const).filter((z) => zoneTakes(template, z, item.kind));
  const { view: shown, lent, rezoned } = viewOf(state);
  const hidden = shown === state ? [] : state.edges.filter((e) => e.hidden === true);
  const showsIn = hidden.some((e) => e.showIn !== undefined);

  const commitSideBar = (place: SideBarPlace): DropResult | null => {
    let res: DropResult;
    if (shown === state) {
      const moved = moveAmong(state, dragged, place, []);
      if (moved === state) return null;
      const next = markUsed(moved, dragged);
      res = { state: next, layout: solveLanded(next, dragged, prev) };
    } else {
      const moved = moveAmong(shown, dragged, place, hidden);
      if (moved === shown) return null;
      const nextShown = markUsed(moved, dragged);
      const shownSideBar = shown.sideBars?.[side];
      const named = place.zone !== undefined && !!shownSideBar && namesZone(shownSideBar, item.kind);
      const back = withHiddenOf(state, nextShown, lent, dragged, named, rezoned);
      const restored = showsIn ? prune(back) : back;
      res = { state: restored, layout: solveLanded(restored, dragged, prev) };
    }
    const me = res.layout.items[dragged];
    const el = me?.edge ? res.layout.edges[me.edge] : undefined;
    if (!me || me.inMenu || me.floating || !el || el.shrunk || el.cross <= EPS || !sound(res.layout)) return null;
    return res;
  };

  const memoLand = new Map<number, { place: SideBarPlace; result: DropResult } | null>();
  const landAt = (y0: number): { place: SideBarPlace; result: DropResult } | null => {
    if (memoLand.has(y0)) return memoLand.get(y0)!;
    const near: "start" | "end" = y0 + h / 2 < middle ? "start" : "end";
    let found: { place: SideBarPlace; result: DropResult } | null = null;
    for (const zone of [near, near === "start" ? ("end" as const) : ("start" as const)]) {
      if (!zones.includes(zone)) continue;
      const space = zone === "start" ? y0 - a : b - (y0 + h);
      if (space < -EPS) continue;
      const place: SideBarPlace = { kind: "sideBar", side, ring, zone, space: Math.max(0, space) };
      const result = commitSideBar(place);
      if (result && Math.abs(result.layout.items[dragged]!.rect.y - y0) <= 1) {
        found = { place, result };
        break;
      }
    }
    memoLand.set(y0, found);
    return found;
  };

  const tries = zones.length > 0 ? rangeTries(a, b, h, sample) : [];
  const from = tries.find((y0) => !!landAt(y0));
  const to = from === undefined ? undefined : [...tries].reverse().find((y0) => y0 <= from || !!landAt(y0));
  // Short-bar fallback: cannot slide when range is under 1 px (`STEP`).
  if (from === undefined || to === undefined || to - from < STEP) {
    if (isVanishedHome) return null;
    return [{ lane: laneId, edge: null, axis: "y", id: `${laneId}/line`, before: "^", next: "$", landing: probeMe.rect, layout: probeResult.layout, target: baseTarget, hit: hitRect, sideBar: sideBarMeta }];
  }

  const hitsField = hitPieces ? { hits: hitPieces } : {};
  const homeRes = (): DropResult => ({ state, layout: landedLayout(state, seen, dragged, prev) });
  // Pitched mode (`stretchPositions === "pitched"`): spots every `pitch` px along `[from, to]`.
  if (options.stretchPositions === "pitched") {
    const pitch = options.pitch === undefined ? SPOT_PITCH : options.pitch;
    const step = pitch > 0 ? pitch : SPOT_PITCH;
    const out: Raw[] = [];
    const taken: Rect[] = [];
    const homeY = isVanishedHome && own ? own.rect.y : undefined;
    if (homeY !== undefined && own) {
      const hr = homeRes();
      taken.push(own.rect);
      out.push({
        lane: laneId,
        edge: null,
        axis: "y",
        id: `${laneId}/line@home`,
        before: "^",
        next: "$",
        landing: own.rect,
        layout: hr.layout,
        target: { ...baseTarget, hit: hitRect, ...hitsField, after: homeRes },
        hit: hitRect,
        home: true,
        sideBar: sideBarMeta,
      });
    }
    const pushPitched = (y0: number, tag: string): void => {
      const landed = landAt(y0);
      if (!landed) return;
      const r = landed.result.layout.items[dragged]!.rect;
      if (taken.some((t) => Math.abs(t.y - r.y) < step / 2)) return;
      taken.push(r);
      const target: DockDrop = { id: `${baseTarget.id}@${tag}`, priority: 2, hit: hitRect, ...hitsField, slot: r, item: dragged, place: landed.place, after: () => landed.result };
      out.push({ lane: laneId, edge: null, axis: "y", id: `${laneId}/line@${tag}`, before: "^", next: "$", landing: r, layout: landed.result.layout, target, hit: hitRect, pitched: true, sideBar: sideBarMeta });
    };
    pushPitched(from, "0");
    if (to > from + EPS) pushPitched(to, "end");
    let k = 1;
    for (let y0 = from + step; y0 <= to - step + EPS; y0 += step) pushPitched(y0, String(k++));
    return out;
  }

  // Free sliding mode (`stretchPositions !== "pitched"`): one `LaneSlide` spot along `y`.
  const shape = landAt(from)!.result.layout.items[dragged]!.rect;
  const at = (y0: number): Rect => rect(shape.x, y0, shape.width, h);
  const points: { at: number; result?: DropResult; home?: true }[] = [];
  const put = (pos: number, result?: DropResult, isHome?: true): void => {
    const same = points.find((p) => Math.abs(p.at - pos) < 1e-6);
    if (!same) points.push({ at: pos, ...(result ? { result } : {}), ...(isHome ? { home: true as const } : {}) });
    else if (isHome || (result && !same.result)) {
      if (result) same.result = result;
      if (isHome) same.home = true;
    }
  };
  put(from);
  put(to);
  if (zoneTakes(template, "center", item.kind)) {
    const centerRes = commitSideBar({ kind: "sideBar", side, ring, zone: "center" });
    const cy = centerRes?.layout.items[dragged]?.rect.y;
    if (centerRes && cy !== undefined && cy >= from - 1 && cy <= to + 1) put(clamp(cy, from, to), centerRes);
  }
  const homeY = isVanishedHome && own ? clamp(own.rect.y, from, to) : undefined;
  if (homeY !== undefined) put(homeY, homeRes(), true);
  const kept = points
    .filter((p) => homeY === undefined || Math.abs(p.at - homeY) < 1e-6 || Math.abs(p.at - homeY) > 2 * snapDistance)
    .sort((p, q) => p.at - q.at);
  const snaps = kept.map((p) => p.at);
  const snapResultOf = (y0: number): DropResult | undefined => kept.find((p) => Math.abs(p.at - y0) < 1e-6)?.result;
  const startAt = (raw: number): number => slideStartAt(raw, from, to, snaps, snapDistance);
  const nearest = (y0: number): { place: SideBarPlace; result: DropResult } => {
    const order = tries.map((t, i) => ({ t, i })).sort((p, q) => Math.abs(p.t - y0) - Math.abs(q.t - y0) || p.i - q.i);
    return landAt(order.find(({ t }) => !!landAt(t))!.t)!;
  };
  const results = new Map<string, DropResult>();
  const commitAt = (y0: number): DropResult => {
    const snapRes = snapResultOf(y0);
    const k = `${snapRes ? "snap " : ""}${Math.round(y0 * 1000) / 1000}`;
    const known = results.get(k);
    if (known) return known;
    const result = snapRes ?? (landAt(y0) ?? nearest(y0)).result;
    results.set(k, result);
    return result;
  };
  const restY = homeY ?? from;
  const restResult = commitAt(restY);
  const landing = isVanishedHome && own ? own.rect : (restResult.layout.items[dragged]?.rect ?? at(restY));
  const restLaid = restResult.layout.items[dragged];
  const inStretch = { width: (restLaid?.rect ?? landing).width, height: h };
  const withGrabAt = makeGrabMemo();
  const target: DockDrop = {
    id: baseTarget.id,
    priority: isVanishedHome ? 1 : 2,
    hit: hitRect,
    ...hitsField,
    slot: landing,
    item: dragged,
    place: isVanishedHome ? { kind: "home" } : baseTarget.place,
    after: (point: Point, grab?: DockGrab) => {
      const aimAt = (g: Point): { y0: number; r: DropResult } => {
        const y0 = startAt(point.y - g.y);
        return { y0, r: commitAt(y0) };
      };
      const { result, grab: g } = aimOnce(grabs(grab), "lane", { laid: restLaid, size: inStretch }, aimAt, (x) => x.r.layout.items[dragged], (l) => sizeOf(l.rect));
      return withGrabAt(result.r, g, result.y0);
    },
  };
  return [
    {
      lane: laneId,
      edge: null,
      axis: "y",
      id: `${laneId}/line@slide`,
      before: "^",
      next: "$",
      landing,
      layout: restResult.layout,
      target,
      hit: hitRect,
      ...(isVanishedHome ? { home: true as const } : {}),
      slide: { from, to, snaps, snapDistance, step: STEP, first: at(from), last: at(to) },
      sideBar: sideBarMeta,
    },
  ];
}
