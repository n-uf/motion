import { isHeld, type ModifierKey, type Modifiers } from "../keys";
import type { Point, Rect } from "../shapes";
import { HAND_SPEED } from "./hand-speed";

/**
 * The drag intent model's tuning. Distances in px, speeds in px/ms, times in
 * ms; every value can be overridden per intent (see
 * {@link DragIntentOptions.tuning}).
 */
export interface DragTuning {
  /** A mouse press lifts once the pointer has moved this far. */
  readonly lift: number;
  /** A touch press lifts only after it has been held this long… */
  readonly touchHold: number;
  /** …and then moved this far (moving that far before the hold is over is not a drag). */
  readonly touchLift: number;
  /** The pointer's speed is measured over this window and smoothed. */
  readonly speedWindow: number;
  /** Aiming: the smoothed speed is below this… */
  readonly aimSpeed: number;
  /** …or the pointer has stayed within `still` px of one spot for `dwell` ms. */
  readonly still: number;
  readonly dwell: number;
  /** The current target holds while the pointer is within this band of its zone. */
  readonly band: number;
  /** A higher-priority target takes over at once when the pointer is this far inside it. */
  readonly breakthrough: number;
  /**
   * The band and the breakthrough scale with the zones: along each axis they are at most this share of the held
   * zone's extent and of the extent of the zone under the pointer (its `hit`), so a small zone (a 28 px row) can be
   * entered by a direct glide from its neighbor. Below a quarter, the pointer at a quarter of a zone is past them.
   */
  readonly bandShare: number;
  /** A gap between zones shorter than this keeps the current target (for a pointer that aims). */
  readonly gapGrace: number;
  /** Aiming, the shown target moves to another one only once that one has held this long. */
  readonly switchHold: number;
  /**
   * Room is made once the shown target, and the place in it, have held this long, so a pointer moving across targets
   * doesn't reflow the layout under it. A target with `opensRoom` holds this long before it shows, its room with it.
   */
  readonly roomAfter: number;
  /** The pointer has left the item's home once it is outside the home shrunk by this much on every side. */
  readonly homeInset: number;
  /**
   * Spring-loading: a target marked `arm: "dwell"` takes the drop only once the pointer has stayed in its zone this long
   * (ms); before that it is no target, so a fast pass, or a drop before it, lands on what lies beneath. 0 arms it at once.
   * Armed, its zone is its `armedHit` (the magnet: its band); moving out past that band's outer edge disarms it, and
   * re-entering needs a new full dwell. It arms only after the pointer has ENTERED its zone during the drag: the point
   * the drag starts at counts as not entered, so a drag that starts inside the zone (a grip under a strip at the
   * window's edge) must leave it and come back before it can arm; entering from over home counts.
   */
  readonly armAfter: number;
  /**
   * The lift zone, a radius in px about the point the drag was lifted at ({@link DragIntentOptions.lift}, else the first
   * sample): no spring-loaded target arms by dwell inside it. Coming back to where you lifted and pausing is the
   * "changed my mind" gesture, so it commits nothing even where a strip lies over the grip (a grip at the window's
   * edge). 16 px is about a grip's size. Elsewhere, home under a strip included, arming works as before, and the arm key
   * forces the nearest spring-loaded target anywhere, the lift zone too.
   */
  readonly liftZone: number;
  /** The keys that win over geometry while held (see {@link DragModifiers}). */
  readonly modifiers: DragModifiers;
}

/**
 * The modifier keys held on a sample (a pointer event's `shiftKey`, `altKey`, `ctrlKey`, `metaKey`): the recognizer's
 * {@link Modifiers}, any field left out not held.
 */
export type DragKeys = Partial<Modifiers>;

/**
 * Keys that win over geometry: while `floatKey` is held the drop floats (the `free` target) wherever the pointer is,
 * except over a refusal (the frame is refused) or outside the float's `bounds` (nothing);
 * while `armKey` is held it goes to the nearest spring-loaded target (marked `arm`), armed, without reaching it.
 * `floatKey` wins when both are held. `on: false` turns both off.
 */
export interface DragModifiers {
  readonly on: boolean;
  readonly floatKey: ModifierKey;
  readonly armKey: ModifierKey;
}

/**
 * The defaults: a mouse lifts after 5 px, a touch after a 180 ms hold and
 * 8 px; aiming is slower than 0.45 px/ms over 50 ms, or within 12 px for
 * 90 ms; a 10 px band and a 4 px breakthrough, each at most a fifth of the
 * zones' extents, and a 120 ms gap grace; a switch waits 150 ms (the shortest
 * an indicator may show); room after 160 ms. A spring-loaded target arms after
 * 200 ms of dwell (long enough that a pass at travelling speed never arms it,
 * short enough to feel like the platforms' spring-loading); Shift floats, ⌘/Ctrl
 * (`"mod"`) goes to the nearest spring-loaded target. Alt is left free: a host
 * keeps it for a meaning of its own, and a key should have one meaning.
 */
export const DRAG_DEFAULTS: DragTuning = {
  lift: 5,
  touchHold: 180,
  touchLift: 8,
  speedWindow: 50,
  aimSpeed: 0.45,
  still: 12,
  dwell: 90,
  band: 10,
  breakthrough: 4,
  bandShare: 0.2,
  gapGrace: 120,
  switchHold: 150,
  roomAfter: 160,
  homeInset: 6,
  armAfter: 200,
  liftZone: 16,
  modifiers: { on: true, floatKey: "shift", armKey: "mod" },
};

/**
 * A drop target: plain data. The spring-loading and room fields (`arm`, `armedHit`, `opensRoom`, `roomHold`, `roomHit`) are
 * the intent's own: they are read here, and `@n-uf/docking`'s `DockDrop` sets them (`@n-uf/placement`'s `Target` has none
 * of them). `hit` is the zone the pointer can be in;
 * `priority` how precise it is (1 beats 2 beats 3; equal priorities go to the
 * smaller zone). `slot` is where the dragged item would land, `label` what to
 * call it; the model reads neither. A `free` target has no slot (the item
 * floats where it is dropped): no room is made for it. `hits`, when given, is
 * the whole zone as several rects (a zone that isn't one rect, `hit` the
 * largest of them): the pointer is in the zone when it is in any of them.
 *
 * `arm: "dwell"` makes it spring-loaded: it is no target until the pointer has
 * dwelt in its zone for `armAfter`; once armed its zone is `armedHit`
 * when given (a magnet: the zone grown), and leaving that disarms it.
 *
 * `refuse: true` makes it a refusal: a place that takes no drop (a host draws nothing over it, and at most says "Can't
 * go here" at the pointer). It takes part in
 * the pick under the pointer at {@link REFUSAL_RANK} (below every target of priority 1 or 2, whatever its own
 * `priority`, above priority 3), but it never becomes the current or the shown target, and a release over it lands
 * nowhere. Where the pick under the pointer is a refusal, no held target's band or gap grace keeps it: nothing shows,
 * and the frame's `refused` says which refusal it is.
 *
 * `bounds`, when given, is the drawn space the zone belongs to (a window's stage): the zone, its band and its gap grace
 * hold only points strictly inside it, so it is half-open toward the outside and a point on `bounds`' boundary or past
 * it is never in it. The window's boundary belongs only to the targets drawn against it: a refusal and a target over
 * the whole plane (the float) carry `bounds`, a gap or a slot doesn't. So a pointer clamped onto the window's edge
 * picks a gap whose hit reaches the edge, else nothing (a held target keeps its band), and never a refusal or the
 * float. Give the intent the window's stage as {@link DragIntentOptions.bounds} and it clamps every sample exactly
 * onto that edge (`x + width`, `y + height`) itself.
 *
 * `opensRoom: true` marks a target whose indicator would lie over what its room moves (a drop at an edge that pushes
 * its neighbor aside). Showing it and making its room are then one decision: it shows only once it has held
 * `roomAfter` ms, and the frame that first shows it already has `room`. A sweep across it moves nothing, as for any
 * target, and no frame draws it over what moves. Until it shows, a release still lands on it. An armed spring-loaded
 * target has its room at once too: its dwell was the decision. `roomHold` is how long this target holds before that
 * decision, in ms, in place of `roomAfter` (a target against the window's edge, which a pointer rarely crosses on its
 * way elsewhere, can wait less). A host that draws only a marker and doesn't use `previewPlan`'s room opens the room
 * on `frame.room && frame.shown?.opensRoom`.
 *
 * `roomHit`, with `opensRoom`, is where the target's room draws the item once it is open (its landing rect: an empty
 * edge is entered over its drawn depth). While the target shows with its room open it holds in `hit ∪ roomHit`: wherever
 * the pointer is in `roomHit` and inside its `bounds` too. What lies there is drawn as the room, so a refusal or a
 * target of the same or a lower precision under it doesn't take over, and the frame isn't `refused` there. A more
 * precise target (a lower `priority`) still takes over once the pointer is past `breakthrough` into it, and a held key
 * still wins. Out of both the target is held as any other (its `hit` and band), so once it goes its zone is `hit` again.
 */
export interface DragTarget {
  readonly id: string;
  readonly priority: 1 | 2 | 3;
  readonly hit: Rect;
  readonly hits?: readonly Rect[];
  readonly slot?: Rect;
  readonly label?: string;
  readonly free?: boolean;
  readonly arm?: "dwell";
  readonly armedHit?: Rect;
  readonly refuse?: true;
  readonly bounds?: Rect;
  readonly opensRoom?: true;
  readonly roomHold?: number;
  readonly roomHit?: Rect;
}

/**
 * Where a refusal ranks in the pick ({@link targetAt}): an ordering rank, not a priority. Priorities stay the integers
 * 1, 2 and 3; a refusal's tier is `refuse: true`, and the pick orders it by this rank on the same scale: after every
 * target of priority 1 and 2 (a refusal and a real target where they meet or overlap: the target wins, so a gap keeps
 * its end), before priority 3 (the float: over drawn space that takes nothing, the refusal wins over floating).
 * Among refusals the smaller zone wins. This is the one export of the rank: `@n-uf/docking`'s reference host (which doesn't
 * import motion) keeps a private copy of the same value, and a test holds the two equal.
 */
export const REFUSAL_RANK = 2.5;

/** A target's rank in the pick: its `priority`, a refusal's {@link REFUSAL_RANK}. Lower wins. */
export const pickRank = (t: Pick<DragTarget, "priority" | "refuse">): number => (t.refuse === true ? REFUSAL_RANK : t.priority);

/** Whether `point` lies strictly inside `bounds` (none: everywhere). */
const within = (bounds: Rect | undefined, point: Point): boolean =>
  !bounds || (point.x > bounds.x && point.x < bounds.x + bounds.width && point.y > bounds.y && point.y < bounds.y + bounds.height);

/** Whether `point` lies in `rect` grown by `margin` px on every side (shrunk, for a negative margin). */
export function inRect(rect: Rect, point: Point, margin = 0): boolean {
  return point.x >= rect.x - margin && point.x <= rect.x + rect.width + margin && point.y >= rect.y - margin && point.y <= rect.y + rect.height + margin;
}

/** How far `point` lies from `rect` (0 inside it). */
const distanceTo = (rect: Rect, point: Point): number =>
  Math.hypot(Math.max(rect.x - point.x, 0, point.x - (rect.x + rect.width)), Math.max(rect.y - point.y, 0, point.y - (rect.y + rect.height)));

/** Whether `point` lies in a target's zone (`hits` when it has them, else `hit`), grown by `margin` px, and inside its `bounds`. */
const inZone = (t: DragTarget, point: Point, margin = 0): boolean => within(t.bounds, point) && (t.hits ? t.hits.some((r) => inRect(r, point, margin)) : inRect(t.hit, point, margin));

/** A margin per axis: px grown (shrunk, when negative) left and right, and above and below. */
interface Margin {
  readonly x: number;
  readonly y: number;
}
/**
 * Whether `point` lies in a target's zone grown by `m.x` px left and right and `m.y` px above and below, and inside its
 * `bounds`: a band never reaches past a zone's bounds (the float's band holds nothing outside the window).
 */
const inZoneBy = (t: DragTarget, point: Point, m: Margin): boolean =>
  within(t.bounds, point) && (t.hits ?? [t.hit]).some((r) => point.x >= r.x - m.x && point.x <= r.x + r.width + m.x && point.y >= r.y - m.y && point.y <= r.y + r.height + m.y);
/** `px`, but along each axis at most `share` of each zone's extent (its `hit`) along it. */
const scaled = (px: number, share: number, zones: readonly (DragTarget | null)[]): Margin => {
  let x = px;
  let y = px;
  for (const z of zones) {
    if (!z) continue;
    x = Math.min(x, share * z.hit.width);
    y = Math.min(y, share * z.hit.height);
  }
  return { x, y };
};
const negate = (m: Margin): Margin => ({ x: -m.x, y: -m.y });

const area = (r: Rect): number => r.width * r.height;
/** A target's zone's area: its `hits` together, else its `hit`. */
const zoneArea = (t: DragTarget): number => (t.hits ? t.hits.reduce((s, r) => s + area(r), 0) : area(t.hit));

/**
 * The most precise target under `point`: the lowest rank ({@link pickRank}: the priority, a refusal's
 * {@link REFUSAL_RANK}), then the smallest zone; null when none is. A zone holds its edges (a closed rect), except
 * toward the outside of its `bounds`.
 */
export function targetAt<T extends DragTarget>(targets: readonly T[], point: Point): T | null {
  let best: T | null = null;
  for (const t of targets) {
    if (!inZone(t, point)) continue;
    if (!best || pickRank(t) < pickRank(best) || (pickRank(t) === pickRank(best) && zoneArea(t) < zoneArea(best))) best = t;
  }
  return best;
}

/** What a press does so far: not yet a drag (`wait`), a drag (`lift`), or never one (`refuse`: a touch that moved too soon). */
export type LiftDecision = "wait" | "lift" | "refuse";

/**
 * The lift rule for a press that has moved `distance` px in `elapsed` ms. A
 * mouse (or pen) lifts at `lift` px. A touch lifts only after `touchHold` ms,
 * then at `touchLift` px; moving `touchLift` px before the hold is over
 * refuses the drag (the finger is scrolling or swiping).
 */
export function liftDecision(press: { readonly touch: boolean; readonly distance: number; readonly elapsed: number }, tuning: Partial<DragTuning> = {}): LiftDecision {
  const t = { ...DRAG_DEFAULTS, ...tuning };
  if (!press.touch) return press.distance >= t.lift ? "lift" : "wait";
  if (press.elapsed < t.touchHold) return press.distance >= t.touchLift ? "refuse" : "wait";
  return press.distance >= t.touchLift ? "lift" : "wait";
}

/** One update's answer. */
export interface DragFrame<T extends DragTarget> {
  /** The target the drop indicator shows, or null. */
  readonly shown: T | null;
  /**
   * The others make room for the shown target: it, and the place in it, have held `roomAfter` ms. For a target with
   * `opensRoom`, or an armed spring-loaded one, from the first frame that shows it.
   */
  readonly room: boolean;
  /**
   * The place the room is made for, or null. Within one target it stays on
   * the old place until a new one has held `roomAfter` ms (see
   * {@link DragIntentOptions.placeOf}).
   */
  readonly roomPlace: string | null;
  /** The pointer is aiming: slow, or nearly still for a moment. */
  readonly aiming: boolean;
  /**
   * The pointer is back inside `home` after it has been outside `home` itself. Never true at the press, nor while the
   * pointer only moves about inside `home`, even near its edge (where `state.leftHome` is already true: that flag is for
   * the indicator's gate and uses `homeInset`; this one does not). Over home no target is shown and a release does
   * nothing, so a host that wants to say "a drop here returns it" draws its own indicator for this frame (at the home
   * rect); the intent still shows no target. Home holds wherever it lies.
   */
  readonly atHome: boolean;
  /**
   * A spring-loaded target (`arm: "dwell"`) the pointer is in and dwelling on, not armed yet (a host highlights it), or
   * null. Once it arms it is a target like any other and may show.
   */
  readonly arming: T | null;
  /**
   * A key held wins over geometry this frame: `"float"` (the float key) or `"armed"` (the arm key: the nearest
   * spring-loaded target, armed), else null. The float key chooses the float over the other targets, not over a refusal
   * or outside the window: there it is still `"float"` (the key is held), but nothing shows, a release lands nowhere,
   * and over a refusal `refused` says which.
   */
  readonly forced: "float" | "armed" | null;
  /**
   * The refusal (a target with `refuse: true`) the pointer is over, when it is the pick there: no target shows. A host
   * never draws the refused place; it may say "Can't go here" at the pointer. Null otherwise, and while a key forces a target; with the float key
   * held over a refusal it is that refusal (the key doesn't float over refused space).
   */
  readonly refused: T | null;
  /**
   * What a release at this frame's point lands on, by the one check `release` makes, or null (nowhere, or the item
   * goes home). A host draws the landing from it, so what it draws and what a release lands on never disagree.
   */
  readonly landing: T | null;
}

/** What a drag intent knows now. */
export interface DragIntentState<T extends DragTarget> {
  /** The pointer's smoothed speed, px/ms. */
  readonly speed: number;
  /** The target under the pointer as the hysteresis holds it, or null. */
  readonly current: T | null;
  /** The target the indicator shows, or null. */
  readonly shown: T | null;
  /** The pointer has left the item's home. */
  readonly leftHome: boolean;
}

export interface DragIntentOptions<T extends DragTarget> {
  /**
   * Where the item was lifted from: the indicator stays off until the pointer leaves it, and a release there does
   * nothing. Absent: no home (the pointer has left it from the first sample, and a release anywhere lands on what is
   * under it), for a host whose targets hold the item's own place themselves.
   */
  readonly home?: Rect;
  /** Where the press that lifted the item was (the grip); default the first sample's point. The lift zone is about it. */
  readonly lift?: Point;
  /**
   * The drawn space the drag happens in (a window's stage), in the same px as the samples: every point `update` and
   * `release` take is clamped onto it, exactly onto its edge (`x + width`, `y + height`), so a pointer past the window
   * picks what is drawn against its edge (see {@link DragTarget}'s `bounds`). Absent: points are taken as given. A view
   * that resizes during the drag passes the new one to {@link DragIntent.setBounds}.
   */
  readonly bounds?: Rect;
  /** Overrides of {@link DRAG_DEFAULTS}. */
  readonly tuning?: Partial<DragTuning>;
  /**
   * The place within a target the pointer is at (a tab index, a stack
   * position, a pane's edge), unique across targets; default: the target's id.
   * Moving between places of the shown target moves the indicator at once but
   * the room only once the new place has held `roomAfter` ms.
   *
   * - `previous` is the place this target had on the last sample (null if it
   *   had none), so a place can hold near its boundary (hysteresis).
   * - A null place is no target: there is no drop at that point of the target.
   *   It isn't picked or held, the indicator hides there at once (or shows a
   *   target beneath that has a place), no room opens, and a release there
   *   lands on a target beneath, else goes home.
   * - It is also asked about the current target while the pointer is just
   *   outside its hit zone (within the band, or during the gap grace). Answer
   *   the nearest place there: returning null outside the zone drops the band
   *   and the grace, so the indicator hides a few px past the edge. Return null
   *   only for a part of the target that takes no drop.
   * - It is called on every sample for each target under the pointer and for
   *   the current one, so keep it cheap and free of side effects.
   */
  readonly placeOf?: (target: T, point: Point, previous: string | null) => string | null;
}

/** A drag's intent: feed it the pointer on every frame; it says what the indicator shows and what a release lands on. */
export interface DragIntent<T extends DragTarget> {
  /**
   * A pointer sample at `time` (ms), with the targets as they stand (they may
   * be rebuilt between calls: the model follows them by id). Call it once a
   * frame while the item is held, also when the pointer doesn't move: a
   * dwell is time passing. `keys`: the modifier keys held now (see {@link DragModifiers}).
   */
  update(point: Point, time: number, targets: readonly T[], keys?: DragKeys): DragFrame<T>;
  /**
   * What a release at `point` and `time` lands on: the shown target whenever one shows (a drop lands where the
   * indicator was), else the target under the pointer, else null (the item goes home). A release over home is null: it
   * does nothing. With a modifier key held (`keys`), the target the key picks, even over home. A point that differs
   * from the last `update`'s is that update's sample first, so a last jump of the pointer counts. That sample is no
   * frame: `HAND_SPEED.gap` (40) ms or more after the last `update` it is stamped at that update's time, so no dwell,
   * arm, switch hold, room or gap grace runs on through time no frame drew, and it keeps the speed that update read.
   * Call it with the pointer-up point and time, with no `update` of your own first.
   */
  release(point: Point, time: number, targets: readonly T[], keys?: DragKeys): T | null;
  /** The drawn space changed during the drag (the view resized): later points are clamped onto `bounds`, or none. */
  setBounds(bounds: Rect | undefined): void;
  /**
   * Hide the indicator (the view is scrolling under the pointer, say). The
   * aim starts afresh: the next sample never counts as aiming, and a dwell
   * starts again.
   */
  hide(time: number): void;
  /** The item's home moved with the view (it scrolled) by (dx, dy). With no home, nothing. */
  moveHome(dx: number, dy: number): void;
  readonly state: DragIntentState<T>;
  readonly tuning: DragTuning;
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
  const placeOf = options.placeOf ?? ((t: T) => t.id);
  // Each target's place on the last sample, by id: its `previous` on the next.
  let lastPlaces = new Map<string, string | null>();
  let home: Rect | null = options.home ? { ...options.home } : null;
  let samples: { x: number; y: number; t: number }[] = [];
  let cur: T | null = null;
  let curSince = 0;
  let lastInside = 0;
  let shown: T | null = null;
  let shownSince = 0;
  let place: string | null = null;
  let placeSince = 0;
  let roomPlace: string | null = null;
  let leftHome = false;
  // The pointer has been outside `home` itself (`leftHome` turns on already near its edge): `atHome`'s own memory.
  let wentOut = false;
  let speed = 0;
  let anchor: Point | null = null;
  let stillSince = 0;
  let restart = false;
  // The drawn space every point is clamped onto (`bounds`), and the last point `update` took (after the clamp).
  let bounds: Rect | undefined = options.bounds ? { ...options.bounds } : undefined;
  let lastPoint: Point | null = null;
  /** The time of the last `update` (the last frame). */
  let lastT = 0;
  /** The sample being taken is the release's own, `HAND_SPEED.gap` ms or more after the last frame (see `release`). */
  let unseen = false;
  const clampInto = (p: Point): Point =>
    bounds ? { x: Math.min(Math.max(p.x, bounds.x), bounds.x + bounds.width), y: Math.min(Math.max(p.y, bounds.y), bounds.y + bounds.height) } : p;
  // Spring-loading: the target armed (by id), and the one the pointer dwells on and since when.
  let armedId: string | null = null;
  let armingId: string | null = null;
  let armingSince = 0;
  // The spring-loaded targets (by id) the pointer has been outside of during this drag: only those can arm.
  const wasOutside = new Set<string>();
  // The point the drag was lifted at: no spring-loaded target arms by dwell within `liftZone` of it.
  let liftAt: Point | null = options.lift ? { ...options.lift } : null;
  const same =(a: T | null, b: T | null): boolean => (a === null || b === null ? a === b : a.id === b.id);
  // Targets may be rebuilt between calls: follow the ones held by id.
  const follow = (t: T | null, targets: readonly T[]): T | null => (t ? (targets.find((x) => x.id === t.id) ?? t) : null);
  /** An armed target as it acts: its zone is `armedHit` (the magnet) when it has one. */
  const asArmed = (x: T): T => {
    if (!x.armedHit) return x;
    const { hits: _pieces, ...rest } = x;
    return { ...rest, hit: x.armedHit } as T;
  };
  /** The targets as they act now: a spring-loaded one only once armed, in its armed zone. */
  const acting = (targets: readonly T[]): T[] => targets.filter((x) => x.arm !== "dwell" || x.id === armedId).map((x) => (x.id === armedId ? asArmed(x) : x));
  /**
   * The target a held key picks at `p`: the float key the `free` target, the arm key the nearest spring-loaded one.
   * The float key chooses the float over the other targets, not over refusals or outside the window: where the pick at
   * `p` (`has`: a target with a place there, or a refusal) is a refusal, it picks nothing and says which refusal;
   * outside the float's `bounds` (a pointer clamped onto the window's edge) it picks nothing. The arm key's drop lands
   * on the spring-loaded target, not where the pointer is, so neither applies to it.
   */
  const forcedBy = (keys: DragKeys | undefined, p: Point, targets: readonly T[], has: (x: T) => boolean): { kind: "float" | "armed"; target: T | null; refused: T | null } | null => {
    const m = tuning.modifiers;
    if (!m.on || !keys) return null;
    if (isHeld(keys, m.floatKey)) {
      const f = targets.find((x) => x.free);
      if (!f) return null;
      const under = targetAt(acting(targets).filter((x) => inZone(x, p) && has(x)), p);
      if (under?.refuse === true) return { kind: "float", target: null, refused: under };
      return within(f.bounds, p) ? { kind: "float", target: f, refused: null } : { kind: "float", target: null, refused: null };
    }
    if (!isHeld(keys, m.armKey)) return null;
    let best: T | null = null;
    let bestD = Infinity;
    for (const x of targets) {
      if (x.arm !== "dwell") continue;
      const d = distanceTo(asArmed(x).hit, p);
      if (d < bestD) {
        best = x;
        bestD = d;
      }
    }
    return best ? { kind: "armed", target: asArmed(best), refused: null } : null;
  };

  /** What a release at `point` lands on, as things stand now: `release`'s answer, and every frame's `landing`. */
  const landAt = (point: Point, given: readonly T[], keys: DragKeys | undefined): T | null => {
    // A key held wins over geometry, home included; the float key over a refusal or outside the window lands nowhere.
    const forced = forcedBy(keys, point, given, (x) => x.refuse === true || placeOf(x, point, lastPlaces.get(x.id) ?? null) !== null);
    if (forced) {
      const ft = forced.target;
      return ft ? (given.find((x) => x.id === ft.id) ?? ft) : null;
    }
    // Over home a release does nothing, except onto an armed spring-loaded target whose zone overlaps home.
    if (home && inRect(home, point)) {
      const armed = armedId === null ? null : given.find((x) => x.id === armedId);
      return armed && inZone(asArmed(armed), point) && placeOf(armed, point, lastPlaces.get(armed.id) ?? null) !== null ? armed : null;
    }
    const targets = acting(given);
    // Drop = shown: a shown target is kept until it hides (flying out past its band hides it at once).
    const s = shown && !(shown.arm === "dwell" && shown.id !== armedId) ? follow(shown, given) : null;
    // The target under the pointer that has a place there (a null place is no drop); a refusal there lands nowhere.
    const under = targetAt(
      targets.filter((x) => inZone(x, point) && (x.refuse === true || placeOf(x, point, lastPlaces.get(x.id) ?? null) !== null)),
      point,
    );
    if (s) return s;
    return under && !under.refuse ? (given.find((x) => x.id === under.id) ?? under) : null;
  };

  function update(point: Point, time: number, given: readonly T[], keys?: DragKeys): DragFrame<T> {
      const p = clampInto(point);
      lastPoint = p;
      const t = time;
      lastT = t;
      samples.push({ x: p.x, y: p.y, t });
      while (samples.length > 2 && t - samples[0]!.t > tuning.speedWindow) samples.shift();
      const a = samples[0]!;
      // (The release's own sample after time no frame drew keeps the speed the last frame read: stamped at that frame's
      // time, its move would read as one made in no time, end the aim and land a target no frame showed.)
      if (!unseen) speed = speed * 0.5 + (Math.hypot(p.x - a.x, p.y - a.y) / Math.max(1, t - a.t)) * 0.5;
      if (!anchor || Math.hypot(p.x - anchor.x, p.y - anchor.y) > tuning.still) {
        anchor = { x: p.x, y: p.y };
        stillSince = t;
      }
      if (!home || !inRect(home, p, -tuning.homeInset)) leftHome = true;
      const atHome = !!home && inRect(home, p);
      if (!atHome) wentOut = true;
      // Each target's place at this point, worked out once per sample; a null place is no target.
      const places = new Map<string, string | null>();
      const placeAt = (x: T): string | null => {
        if (!places.has(x.id)) places.set(x.id, placeOf(x, p, lastPlaces.get(x.id) ?? null));
        return places.get(x.id)!;
      };
      const live = (x: T | null): x is T => x !== null && placeAt(x) !== null;
      // Spring-loading: the armed target holds while the pointer is in its armed zone; a target the pointer dwells in
      // arms once it has held `armAfter`. A key held wins over both.
      const forced = forcedBy(keys, p, given, (x) => x.refuse === true || live(x));
      if (armedId !== null) {
        const was = given.find((x) => x.id === armedId);
        if (!was || forced || !inZone(asArmed(was), p) || !live(was)) armedId = null;
      }
      // Spring-loading is not gated by `atHome`: a strip that overlaps the item's own place still arms by dwell.
      // A spring-loaded target arms only after the pointer has entered it: one it has been outside of during the drag.
      for (const x of given) if (x.arm === "dwell" && !inZone(x, p)) wasOutside.add(x.id);
      // Inside the lift zone nothing arms by dwell ("changed my mind"); the arm key still forces the nearest one.
      liftAt ??= { x: p.x, y: p.y };
      const inLiftZone = Math.hypot(p.x - liftAt.x, p.y - liftAt.y) <= tuning.liftZone;
      const dwelling = forced || inLiftZone ? null : targetAt(given.filter((x) => x.arm === "dwell" && x.id !== armedId && wasOutside.has(x.id) && inZone(x, p) && live(x)), p);
      let armedNow = false;
      if (!dwelling || armedId !== null) armingId = null;
      else {
        if (armingId !== dwelling.id) {
          armingId = dwelling.id;
          armingSince = t;
        }
        if (t - armingSince >= tuning.armAfter) {
          armedId = dwelling.id;
          armingId = null;
          armedNow = true;
        }
      }
      const arming = armingId === null ? null : (given.find((x) => x.id === armingId) ?? null);
      const targets = acting(given);
      // Home holds wherever it lies (the item's own place beats a refusal).
      const homeHolds = atHome;
      // Over home no target is picked, except a spring-loaded one that is armed (its zone overlaps home): home gates
      // geometry, not an armed dwell.
      const pickable = (x: T): boolean => !homeHolds || (x.arm === "dwell" && x.id === armedId);
      // A refusal takes part in the pick (it needs no place), but it is never a target: never held, never shown.
      const raw = targetAt(targets.filter((x) => pickable(x) && inZone(x, p) && (x.refuse === true || live(x))), p);
      // A spring-loaded target that isn't armed (any more) is no target: neither held nor shown.
      const disarmed = (x: T | null): boolean => x?.arm === "dwell" && x.id !== armedId;
      cur = disarmed(cur) ? null : follow(cur, targets);
      shown = disarmed(shown) ? null : follow(shown, targets);
      if (!live(cur)) cur = null;
      // A target shown with its room open holds in the room it opened (`roomHit`): what lies there is drawn as the room,
      // so a refusal under it is no refusal here.
      const roomHeld = cur && cur.opensRoom === true && cur.roomHit && roomPlace !== null && same(cur, shown) && pickable(cur) && within(cur.bounds, p) && inRect(cur.roomHit, p) ? cur : null;
      const refusedRaw = raw?.refuse === true && !roomHeld ? raw : null;
      // The band about a held zone, and the breakthrough into a zone, scaled with the zones (see `bandShare`).
      const bandOf = (held: T): Margin => scaled(tuning.band, tuning.bandShare, [held, raw && !same(raw, held) ? raw : null]);
      const pastBreakthrough = (x: T): boolean => inZoneBy(x, p, negate(scaled(tuning.breakthrough, tuning.bandShare, [x])));
      // Over a refusal nothing is held: no band and no gap grace keep the current target there.
      let next = refusedRaw ? null : raw;
      if (!refusedRaw && cur && pickable(cur) && (roomHeld !== null || inZoneBy(cur, p, bandOf(cur)))) {
        // Over a `free` target (the float everywhere) there is no edge to hold against: a more precise target takes over
        // once the pointer is in it, so a zone that ends at the window's edge is reached at its very first px. A refusal
        // here lies under the open room: it never takes over.
        const breaks = raw !== null && raw.refuse !== true && !same(raw, cur) && raw.priority < cur.priority && (cur.free === true || pastBreakthrough(raw));
        next = breaks ? raw : cur;
      }
      // The gap grace, like the band, never reaches past a zone's bounds: the float gets no grace outside the window.
      if (!refusedRaw && !next && cur && pickable(cur) && within(cur.bounds, p) && t - lastInside < tuning.gapGrace) next = cur;
      if (next && (inZone(next, p) || same(next, roomHeld))) lastInside = t;
      if (!same(next, cur)) curSince = t;
      cur = next;
      const aiming = !restart && (speed < tuning.aimSpeed || t - stillSince >= tuning.dwell);
      restart = false;
      const show = (s: T | null): void => {
        if (!same(s, shown)) shownSince = t;
        shown = s;
      };
      // Under the pointer (within its band, or in the room it holds), not just kept by the gap grace.
      const under = !!cur && (same(cur, roomHeld) || inZoneBy(cur, p, bandOf(cur)));
      // A target that opens its room as it shows shows only once it has held (`roomHold`, else `roomAfter`): one decision
      // for both, so a sweep moves nothing and the indicator never lies over what the room will move. An armed one has
      // had its dwell.
      const ready = (x: T): boolean => x.opensRoom !== true || x.arm === "dwell" || t - curSince >= (x.roomHold ?? tuning.roomAfter);
      // A shown target with no place here is no drop: the indicator hides at once (the switch hold is for targets).
      if (shown && !live(shown)) show(null);
      if (!shown) {
        if (cur && under && leftHome && aiming && ready(cur)) show(cur);
      } else if (same(cur, shown)) {
        // It stays while its target holds; but a pointer flying out past the band hides it at once.
        if (!aiming && !under) show(null);
        else shown = cur;
      } else if (!cur || !aiming) {
        show(null);
      } else if ((cur.priority < shown.priority && (shown.free === true || pastBreakthrough(cur))) || (under && t - curSince >= tuning.switchHold)) {
        // Not ready yet: the old indicator goes, and a release lands on the target under the pointer.
        show(ready(cur) ? cur : null);
      }
      // An armed target shows at once: the dwell was the aim. A key held wins over all of it.
      if (armedNow && cur?.id === armedId && under) show(cur);
      // A key that picks nothing here (the float key over a refusal or outside the window) shows nothing.
      if (forced) {
        if (!same(forced.target, cur)) curSince = t;
        cur = forced.target;
        show(forced.target);
      }
      // The place within the shown target, and the room: after the target and the place have both held; with the target
      // itself where showing it was already that decision (`opensRoom`, an armed target's dwell).
      const at = shown ? placeAt(shown) : null;
      if (at !== place) {
        place = at;
        placeSince = t;
      }
      if (!shown || shown.free) roomPlace = null;
      else if (shown.opensRoom === true || shown.arm === "dwell") roomPlace = place;
      else if (t - shownSince >= tuning.roomAfter && t - placeSince >= tuning.roomAfter) roomPlace = place;
      else if (shownSince === t) roomPlace = null;
      lastPlaces = places;
      // With a key held, the refusal is the one the key's pick met (the float key over a refusal), else none.
      const refused = forced ? forced.refused : refusedRaw;
      return { shown, room: roomPlace !== null, roomPlace, aiming, atHome: !forced && wentOut && homeHolds, arming, forced: forced?.kind ?? null, refused, landing: landAt(p, given, keys) };
  }

  return {
    tuning,
    get state(): DragIntentState<T> {
      return { speed, current: cur, shown, leftHome };
    },
    update,
    release(point, time, given, keys) {
      // The last update's sample is the release's: a point that differs from it is one more sample first. That sample is
      // no frame: `HAND_SPEED.gap` ms or more after the last one, it is stamped at the last frame's time, so it counts
      // where the pointer went and none of the time no frame drew (no dwell, arm, switch, room or grace runs on), with the
      // speed the last frame read (no aim ended by a move read as made in no time).
      const p = clampInto(point);
      if (!lastPoint || lastPoint.x !== p.x || lastPoint.y !== p.y) {
        unseen = !!lastPoint && time - lastT >= HAND_SPEED.gap;
        try {
          update(p, unseen ? lastT : time, given, keys);
        } finally {
          unseen = false;
        }
      }
      return landAt(p, given, keys);
    },
    setBounds(next) {
      bounds = next ? { ...next } : undefined;
    },
    hide(time) {
      shown = null;
      cur = null;
      armedId = null;
      armingId = null;
      shownSince = time;
      place = null;
      roomPlace = null;
      lastPlaces = new Map();
      samples = [];
      anchor = null;
      restart = true;
    },
    moveHome(dx, dy) {
      if (home) home = { ...home, x: home.x + dx, y: home.y + dy };
    },
  };
}
