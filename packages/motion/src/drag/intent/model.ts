import type { Point } from "../../shapes";
import { clampInto, inRect, RELEASE_STALE_MS } from "../kinematics";
import { acting, asArmed, forcedBy, springLoad } from "./arm";
import { inZone, inZoneBy, negate, scaled, targetAt, within } from "./pick";
import { follow, intentState, same, type IntentState, type Look } from "./state";
import { DRAG_DEFAULTS, type DragFrame, type DragIntent, type DragIntentOptions, type DragIntentState, type DragKeys, type DragTarget, type DragTuning } from "./types";

/** `point` onto the drawn space. */
const onto = <T extends DragTarget>(s: IntentState<T>, point: Point): Point => (s.bounds ? clampInto(s.bounds, point) : point);

/** What a release at `point` lands on, as things stand now: `release`'s answer, and every frame's `landing`. */
function landAt<T extends DragTarget>(s: IntentState<T>, point: Point, given: readonly T[], keys: DragKeys | undefined): T | null {
  const placed = (x: T): boolean => s.placeOf(x, point, s.lastPlaces.get(x.id) ?? null) !== null;
  // A key held wins over geometry, home included; the float key over a refusal or outside the window lands nowhere.
  const forced = forcedBy(s, keys, point, given, (x) => x.refuse === true || placed(x));
  if (forced) return follow(forced.target, given);
  // Over home a release does nothing, except onto an armed spring-loaded target whose zone overlaps home.
  if (s.home && inRect(s.home, point)) {
    const armed = s.armedId === null ? null : given.find((x) => x.id === s.armedId);
    return armed && inZone(asArmed(armed), point) && placed(armed) ? armed : null;
  }
  // Drop = shown: a shown target is kept until it hides (flying out past its band hides it at once).
  if (s.shown && !(s.shown.arm === "dwell" && s.shown.id !== s.armedId)) return follow(s.shown, given);
  // The target under the pointer that has a place there (a null place is no drop); a refusal there lands nowhere.
  const under = targetAt(
    acting(s, given).filter((x) => inZone(x, point) && (x.refuse === true || placed(x))),
    point,
  );
  return under && !under.refuse ? follow(under, given) : null;
}

/** The sample: the speed, the still spot, home left, and what the pointer is over. */
function lookAt<T extends DragTarget>(s: IntentState<T>, p: Point, t: number, given: readonly T[], keys: DragKeys | undefined): { readonly look: Look<T>; readonly places: ReadonlyMap<string, string | null> } {
  const { tuning } = s;
  s.lastPoint = p;
  s.lastT = t;
  // (The release's own sample after time no frame drew keeps the speed the last frame read: stamped at that frame's time,
  // its move would read as one made in no time, end the aim and land a target no frame showed.)
  s.speed.push(p, t, !s.unseen);
  if (!s.anchor || Math.hypot(p.x - s.anchor.x, p.y - s.anchor.y) > tuning.still) {
    s.anchor = { x: p.x, y: p.y };
    s.stillSince = t;
  }
  if (!s.home || !inRect(s.home, p, -tuning.homeInset)) s.leftHome = true;
  const atHome = !!s.home && inRect(s.home, p);
  if (!atHome) s.wentOut = true;
  const places = new Map<string, string | null>();
  const placeAt = (x: T): string | null => {
    if (!places.has(x.id)) places.set(x.id, s.placeOf(x, p, s.lastPlaces.get(x.id) ?? null));
    return places.get(x.id)!;
  };
  const live = (x: T | null): x is T => x !== null && placeAt(x) !== null;
  const forced = forcedBy(s, keys, p, given, (x) => x.refuse === true || live(x));
  return { look: { p, t, given, keys, atHome, placeAt, live, forced }, places };
}

/** What the hysteresis read: the refusal picked, if any, and whether the pointer is under the held target. */
interface Hold<T extends DragTarget> {
  readonly refused: T | null;
  /** Under the pointer (within its band, or in the room it holds), not just kept by the gap grace. */
  readonly under: boolean;
}

const pastBreakthrough = (tuning: DragTuning, x: DragTarget, p: Point): boolean => inZoneBy(x, p, negate(scaled(tuning.breakthrough, tuning.bandShare, [x])));

/** The current target after this sample (`s.cur`): the pick, or the one held against it. */
function hold<T extends DragTarget>(s: IntentState<T>, look: Look<T>): Hold<T> {
  const { tuning } = s;
  const { p, t, given, atHome, live } = look;
  const targets = acting(s, given);
  // Home holds wherever it lies (the item's own place beats a refusal). Over home no target is picked, except a
  // spring-loaded one that is armed (its zone overlaps home): home gates geometry, not an armed dwell.
  const pickable = (x: T): boolean => !atHome || (x.arm === "dwell" && x.id === s.armedId);
  // A refusal takes part in the pick (it needs no place), but it is never a target: never held, never shown.
  const raw = targetAt(targets.filter((x) => pickable(x) && inZone(x, p) && (x.refuse === true || live(x))), p);
  // A spring-loaded target that isn't armed (any more) is no target: neither held nor shown.
  const disarmed = (x: T | null): boolean => x?.arm === "dwell" && x.id !== s.armedId;
  s.shown = disarmed(s.shown) ? null : follow(s.shown, targets);
  const followed = disarmed(s.cur) ? null : follow(s.cur, targets);
  const cur = live(followed) ? followed : null;
  // A target shown with its room open holds in the room it opened (`roomHit`): what lies there is drawn as the room,
  // so a refusal under it is no refusal here.
  const roomHeld = cur && cur.opensRoom === true && cur.roomHit && s.roomPlace !== null && same(cur, s.shown) && pickable(cur) && within(cur.bounds, p) && inRect(cur.roomHit, p) ? cur : null;
  const refused = raw?.refuse === true && !roomHeld ? raw : null;
  // The band about a held zone, scaled with the zones (see `bandShare`).
  const inBand = (held: T): boolean => inZoneBy(held, p, scaled(tuning.band, tuning.bandShare, [held, raw && !same(raw, held) ? raw : null]));
  // Over a refusal nothing is held: no band and no gap grace keep the current target there.
  let next = refused ? null : raw;
  if (!refused && cur && pickable(cur) && (roomHeld !== null || inBand(cur))) {
    // Over a `free` target (the float everywhere) there is no edge to hold against: a more precise target takes over
    // once the pointer is in it, so a zone that ends at the window's edge is reached at its very first px. A refusal
    // here lies under the open room: it never takes over.
    const breaks = raw !== null && raw.refuse !== true && !same(raw, cur) && raw.priority < cur.priority && (cur.free === true || pastBreakthrough(tuning, raw, p));
    next = breaks ? raw : cur;
  }
  // The gap grace, like the band, never reaches past a zone's bounds: the float gets no grace outside the window.
  if (!refused && !next && cur && pickable(cur) && within(cur.bounds, p) && t - s.lastInside < tuning.gapGrace) next = cur;
  if (next && (inZone(next, p) || same(next, roomHeld))) s.lastInside = t;
  if (!same(next, cur)) s.curSince = t;
  s.cur = next;
  return { refused, under: !!next && (same(next, roomHeld) || inBand(next)) };
}

/** The target the indicator shows after this sample (`s.shown`). */
function show<T extends DragTarget>(s: IntentState<T>, look: Look<T>, under: boolean, aiming: boolean, armedNow: boolean): void {
  const { tuning, cur, shown } = s;
  const { p, t, live, forced } = look;
  const set = (x: T | null): void => {
    if (!same(x, s.shown)) s.shownSince = t;
    s.shown = x;
  };
  // A target that opens its room as it shows shows only once it has held (`roomHold`, else `roomAfter`): one decision
  // for both, so a sweep moves nothing and the indicator never lies over what the room will move. An armed one has
  // had its dwell.
  const ready = (x: T): boolean => x.opensRoom !== true || x.arm === "dwell" || t - s.curSince >= (x.roomHold ?? tuning.roomAfter);
  if (!live(shown)) {
    // A shown target with no place here is no drop: the indicator hides at once (the switch hold is for targets).
    set(cur && under && s.leftHome && aiming && ready(cur) ? cur : null);
  } else if (same(cur, shown)) {
    // It stays while its target holds; but a pointer flying out past the band hides it at once.
    set(!aiming && !under ? null : cur);
  } else if (!cur || !aiming) {
    set(null);
  } else if ((cur.priority < shown.priority && (shown.free === true || pastBreakthrough(tuning, cur, p))) || (under && t - s.curSince >= tuning.switchHold)) {
    // Not ready yet: the old indicator goes, and a release lands on the target under the pointer.
    set(ready(cur) ? cur : null);
  }
  // An armed target shows at once: the dwell was the aim. A key held wins over all of it.
  if (armedNow && cur?.id === s.armedId && under) set(cur);
  // A key that picks nothing here (the float key over a refusal or outside the window) shows nothing.
  if (forced) {
    if (!same(forced.target, cur)) s.curSince = t;
    s.cur = forced.target;
    set(forced.target);
  }
}

/**
 * The place within the shown target, and the room: after the target and the place have both held; with the target itself
 * where showing it was already that decision (`opensRoom`, an armed target's dwell).
 */
function makeRoom<T extends DragTarget>(s: IntentState<T>, look: Look<T>): void {
  const { shown, tuning } = s;
  const { t } = look;
  const at = shown ? look.placeAt(shown) : null;
  if (at !== s.place) {
    s.place = at;
    s.placeSince = t;
  }
  if (!shown || shown.free) s.roomPlace = null;
  else if (shown.opensRoom === true || shown.arm === "dwell") s.roomPlace = s.place;
  else if (t - s.shownSince >= tuning.roomAfter && t - s.placeSince >= tuning.roomAfter) s.roomPlace = s.place;
  else if (s.shownSince === t) s.roomPlace = null;
}

function update<T extends DragTarget>(s: IntentState<T>, point: Point, t: number, given: readonly T[], keys: DragKeys | undefined): DragFrame<T> {
  const { look, places } = lookAt(s, onto(s, point), t, given, keys);
  const { p, forced } = look;
  const { arming, armedNow } = springLoad(s, look);
  const held = hold(s, look);
  const aiming = !s.restart && (s.speed.speed < s.tuning.aimSpeed || t - s.stillSince >= s.tuning.dwell);
  s.restart = false;
  show(s, look, held.under, aiming, armedNow);
  makeRoom(s, look);
  s.lastPlaces = places;
  return {
    shown: s.shown,
    room: s.roomPlace !== null,
    roomPlace: s.roomPlace,
    aiming,
    atHome: !forced && s.wentOut && look.atHome,
    arming,
    forced: forced?.kind ?? null,
    // With a key held, the refusal is the one the key's pick met (the float key over a refusal), else none.
    refused: forced ? forced.refused : held.refused,
    landing: landAt(s, p, given, keys),
  };
}

/**
 * The drag intent model: when the drop indicator shows, which target it
 * shows, when the others make room, and what a release lands on. Pure: fed
 * pointer samples and plain-data targets, no DOM and no clock of its own.
 *
 * - The indicator shows only when the pointer has left the item's home, a
 *   target is under it, and it is aiming (slow, or nearly still for a
 *   moment). Time spent crossing a big target at speed doesn't count.
 * - The most precise target wins (priority, then the smaller zone).
 * - Hysteresis: the current target holds while the pointer is within `band`
 *   px of its zone, unless a more precise one is clearly (`breakthrough` px)
 *   under the pointer; both scale down for small zones (`bandShare` of the
 *   held zone's and the entered zone's extents along each axis), so a small
 *   zone is entered by a direct glide; for a pointer that aims, a short gap between zones
 *   (`gapGrace` ms) keeps it too.
 * - Leaving the shown target: flying, the indicator hides at once; aiming, it
 *   moves to the new target once that has held `switchHold` ms (so no
 *   indicator shows for less than that), at once for a breakthrough. A target
 *   kept only by the gap grace can keep the indicator, never show it.
 * - Room is made once the shown target has held `roomAfter` ms, never for a
 *   free target, and closes at once when it changes. A target with `opensRoom`
 *   holds that long before it shows and has its room in the same frame; an
 *   armed spring-loaded target has its room as it shows. With its room open,
 *   one with a `roomHit` holds wherever the pointer is in that room, over a
 *   refusal or a target no more precise than it under the room included.
 * - Where `placeOf` gives a target no place (null), it is no target: it is
 *   neither shown nor landed on there.
 * - Spring-loading: a target marked `arm: "dwell"` is no target until the
 *   pointer has stayed in its zone `armAfter` (the frame's `arming` says
 *   which one it dwells on); then it is armed: its zone is `armedHit` (the
 *   magnet) and it shows at once. Leaving that zone disarms it.
 * - Keys win over geometry (`modifiers`): the float key shows the `free` target
 *   wherever the pointer is over another target or open space inside the float's
 *   `bounds`, the arm key the nearest target marked `arm`; a release with the
 *   key held lands there. Over a refusal, or outside the float's `bounds`, the
 *   float key picks nothing: nothing shows and a release lands nowhere.
 * - With `bounds`, every point is clamped onto it first (exactly onto its edge).
 */
export function createDragIntent<T extends DragTarget>(options: DragIntentOptions<T>): DragIntent<T> {
  const tuning: DragTuning = { ...DRAG_DEFAULTS, ...options.tuning };
  const s = intentState(options, tuning);
  return {
    tuning,
    get state(): DragIntentState<T> {
      return { speed: s.speed.speed, current: s.cur, shown: s.shown, leftHome: s.leftHome };
    },
    update: (point, time, targets, keys) => update(s, point, time, targets, keys),
    release(point, time, given, keys) {
      // The last update's sample is the release's: a point that differs from it is one more sample first. That sample is
      // no frame: `RELEASE_STALE_MS` or more after the last one, it is stamped at the last frame's time, so it counts
      // where the pointer went and none of the time no frame drew (no dwell, arm, switch, room or grace runs on), with the
      // speed the last frame read (no aim ended by a move read as made in no time).
      const p = onto(s, point);
      if (!s.lastPoint || s.lastPoint.x !== p.x || s.lastPoint.y !== p.y) {
        s.unseen = !!s.lastPoint && time - s.lastT >= RELEASE_STALE_MS;
        try {
          update(s, p, s.unseen ? s.lastT : time, given, keys);
        } finally {
          s.unseen = false;
        }
      }
      return landAt(s, p, given, keys);
    },
    setBounds(next) {
      s.bounds = next ? { ...next } : undefined;
    },
    hide(time) {
      s.shown = null;
      s.cur = null;
      s.armedId = null;
      s.armingId = null;
      s.shownSince = time;
      s.place = null;
      s.roomPlace = null;
      s.lastPlaces = new Map();
      s.speed.restart();
      s.anchor = null;
      s.restart = true;
    },
    moveHome(dx, dy) {
      if (s.home) s.home = { ...s.home, x: s.home.x + dx, y: s.home.y + dy };
    },
  };
}
