/**
 * What a drag intent knows between two samples, as one record (`IntentState`). Each step of `update` is a function of it,
 * the tuning and the sample (`Look`): ./arm, ./hold, ./model.
 */
import type { Point, Rect } from "../../shapes";
import { createAimSpeed, type AimSpeed } from "../kinematics";
import type { DragIntentOptions, DragKeys, DragTarget, DragTuning } from "./types";

export interface IntentState<T extends DragTarget> {
  readonly tuning: DragTuning;
  readonly placeOf: NonNullable<DragIntentOptions<T>["placeOf"]>;
  /** The drawn space every point is clamped onto. */
  bounds: Rect | undefined;

  /** The last point `update` took (after the clamp), and the time of that update (the last frame). */
  lastPoint: Point | null;
  lastT: number;
  /** The sample being taken is the release's own, `RELEASE_STALE_MS` or more after the last frame (see `release`). */
  unseen: boolean;

  readonly speed: AimSpeed;
  /** Where the pointer has stayed within `still` px since `stillSince`. */
  anchor: Point | null;
  stillSince: number;
  /** The aim starts afresh: the next sample never counts as aiming. */
  restart: boolean;

  home: Rect | null;
  leftHome: boolean;
  /** The pointer has been outside `home` itself (`leftHome` turns on already near its edge): `atHome`'s own memory. */
  wentOut: boolean;

  /** Each target's place on the last sample, by id: its `previous` on the next. */
  lastPlaces: ReadonlyMap<string, string | null>;

  /** The target the hysteresis holds, since when, and when the pointer was last in its zone. */
  cur: T | null;
  curSince: number;
  lastInside: number;
  /** The target the indicator shows, and since when. */
  shown: T | null;
  shownSince: number;
  /** The place within the shown target, since when, and the one the room is made for. */
  place: string | null;
  placeSince: number;
  roomPlace: string | null;

  /** Spring-loading: the target armed (by id), and the one the pointer dwells on and since when. */
  armedId: string | null;
  armingId: string | null;
  armingSince: number;
  /** The spring-loaded targets (by id) the pointer has been outside of during this drag: only those can arm. */
  readonly wasOutside: Set<string>;
  /** The point the drag was lifted at: no spring-loaded target arms by dwell within `liftZone` of it. */
  liftAt: Point | null;
}

export function intentState<T extends DragTarget>(options: DragIntentOptions<T>, tuning: DragTuning): IntentState<T> {
  return {
    tuning,
    placeOf: options.placeOf ?? ((t: T) => t.id),
    bounds: options.bounds ? { ...options.bounds } : undefined,
    lastPoint: null,
    lastT: 0,
    unseen: false,
    speed: createAimSpeed(tuning.speedWindow),
    anchor: null,
    stillSince: 0,
    restart: false,
    home: options.home ? { ...options.home } : null,
    leftHome: false,
    wentOut: false,
    lastPlaces: new Map(),
    cur: null,
    curSince: 0,
    lastInside: 0,
    shown: null,
    shownSince: 0,
    place: null,
    placeSince: 0,
    roomPlace: null,
    armedId: null,
    armingId: null,
    armingSince: 0,
    wasOutside: new Set(),
    liftAt: options.lift ? { ...options.lift } : null,
  };
}

/** What a held key picks: the target it forces, or the refusal that stops it. */
export interface Forced<T extends DragTarget> {
  readonly kind: "float" | "armed";
  readonly target: T | null;
  readonly refused: T | null;
}

/** One sample as every step of `update` reads it. */
export interface Look<T extends DragTarget> {
  readonly p: Point;
  readonly t: number;
  /** The targets as the host gave them. */
  readonly given: readonly T[];
  readonly keys: DragKeys | undefined;
  /** The pointer is over the item's home. */
  readonly atHome: boolean;
  /** A target's place at this point, worked out once per sample; null: it is no target here. */
  readonly placeAt: (x: T) => string | null;
  readonly live: (x: T | null) => x is T;
  readonly forced: Forced<T> | null;
}

export const same = (a: DragTarget | null, b: DragTarget | null): boolean => (a === null || b === null ? a === b : a.id === b.id);

/** Targets may be rebuilt between calls: the ones held are followed by id. */
export const follow = <T extends DragTarget>(t: T | null, targets: readonly T[]): T | null => (t ? (targets.find((x) => x.id === t.id) ?? t) : null);

