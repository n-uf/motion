/** The public types of signals, computed values and effects. */

/** A value that can be read reactively. */
export interface ReadonlySignal<T> {
  /** The current value. Read inside a computed or an effect, it becomes a dependency. */
  readonly value: T;
  /** The current value, without becoming a dependency. */
  peek(): T;
}

/** A value that can be read reactively and written. */
export interface Signal<T> extends ReadonlySignal<T> {
  /** The current value. Writing a different value (by `equals`) notifies dependants. */
  value: T;
}

/** Decides whether a new value is the same as the old one (then nothing is notified). */
export type Equals<T> = (previous: T, next: T) => boolean;

/** Options of `signal` and `computed`. */
export interface SignalOptions<T> {
  /** Equality used to skip notifications. Default `Object.is`; `false` notifies on every write. */
  readonly equals?: Equals<T> | false;
}

/** What an effect function may return: a cleanup, run before the next run and on dispose. */
export type EffectCleanup = () => void;

/** Options of `effect`. */
export interface EffectOptions {
  /**
   * Where the effect's runs go. Without it, an effect runs synchronously at the
   * end of the outermost batch. With it, the first run and every re-run are
   * handed to `schedule(run)`; `run` is the same function each time, so a
   * scheduler that dedupes by identity (a frame loop's `scheduler(phase)`)
   * runs the effect once however many changes arrived.
   */
  readonly schedule?: (run: () => void) => void;
}
