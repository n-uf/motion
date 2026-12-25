import type { Animatable } from "./shapes";

/** An animator whose motion can be written from another origin: the spring and the settle (`values/step.ts`). */
export interface Translatable {
  /**
   * Move the value and the target together by `by` (the same shape): the same motion written from another origin. The
   * velocity and whether it is at rest are kept.
   */
  translate(by: Animatable): void;
}

/**
 * Move a settle's value and target together by `by` (the same shape), keeping its velocity and whether it is at rest:
 * the same motion, written from another origin. Internal to the library (no entry exports it): the layout motion's
 * `rebase` uses it on the settles it made. A range (`SettleConfig.within`) is not moved: a caller with one moves it
 * itself (the layout motion's settles have none).
 */
export function translateSettle<T extends Animatable>(settle: { readonly value: T }, by: T): void {
  (settle as unknown as Translatable).translate(by);
}
