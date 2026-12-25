/**
 * The drag intent's public types and defaults: its tuning, targets, frame, options and the intent itself. The rules
 * that read them are in docs/motion.md, "Drag intent".
 */
import type { ModifierKey, Modifiers } from "../../keys";
import type { Point, Rect } from "../../shapes";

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
