import type { Point } from "../shapes";

/**
 * What the two drag models share, by shape: a sample in and a frame out (`update`), what a release lands (`release`), and
 * the view moved under the pointer (`hide`). `TArgs` is what a model takes with each sample beside the point and the time.
 * A `DragIntent<T>` is a `DragModel<DragFrame<T>, T | null, [targets: readonly T[], keys?: DragKeys]>` and a `LandingModel`
 * a `DragModel<LandingFrame, LandingRelease, [keys?: DragKeys]>`, so a host's drag loop can take either. The models stay
 * two: they answer different questions, and neither is made from this.
 */
export interface DragModel<TFrame, TRelease, TArgs extends readonly unknown[] = readonly []> {
  /** A pointer sample at `time` (ms, never earlier than the one before). */
  update(point: Point, time: number, ...args: TArgs): TFrame;
  /** What a release at `point` and `time` lands: called with the pointer-up point and time, and no `update` first. */
  release(point: Point, time: number, ...args: TArgs): TRelease;
  /** The view moved under the pointer (a scroll) at `time`: nothing is held until the next sample. */
  hide(time: number): void;
}
