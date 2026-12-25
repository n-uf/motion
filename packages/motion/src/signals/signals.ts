/** Signals: reactive values, computed values and effects, made on the graph in ./graph. */
import { ComputedNode, EffectNode, SignalNode } from "./graph";
import type { EffectCleanup, EffectOptions, ReadonlySignal, Signal, SignalOptions } from "./types";

/** A writable reactive value. */
export function signal<T>(initial: T, options?: SignalOptions<T>): Signal<T> {
  return new SignalNode(initial, options?.equals ?? Object.is);
}

/**
 * A value derived from other signals. It recomputes lazily, on read, and only
 * when a source changed; `fn` gets the previous value. If `fn` throws, reading
 * the computed throws the same error until a source changes.
 */
export function computed<T>(fn: (previous: T | undefined) => T, options?: SignalOptions<T>): ReadonlySignal<T> {
  return new ComputedNode(fn, options?.equals ?? Object.is);
}

/**
 * Run `fn` now (or through `options.schedule`) and again whenever a signal it
 * read changes. Returns `dispose`. If the first synchronous run throws, the
 * effect is disposed and the error rethrown.
 */
export function effect(fn: () => void | EffectCleanup, options?: EffectOptions): () => void {
  const node = new EffectNode(fn, options?.schedule);
  const dispose = (): void => node.dispose();
  if (node.schedule !== undefined) {
    node.schedule(node.run);
    return dispose;
  }
  try {
    node.run();
  } catch (error) {
    node.dispose();
    throw error;
  }
  return dispose;
}

/** Whether `value` is a signal or a computed value made by this module. */
export function isSignal(value: unknown): value is ReadonlySignal<unknown> {
  return value instanceof SignalNode || value instanceof ComputedNode;
}
