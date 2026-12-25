import type { FrameInfo, FrameLoop, Phase } from "../clock";
import type { Rect } from "../shapes";
import { SETTLE_TEMPO } from "../values";
import { createItem, type Drawable, type DrawEntry, type ItemHost, type LayoutItem, type MovingItem } from "./item";

/** A task the layout motion runs on every frame before it steps the items; true keeps the frames coming. */
export type LayoutTask = (frame: FrameInfo) => boolean | void;

export interface LayoutMotionOptions {
  /** The frame loop every item steps on (one loop for all of them). */
  readonly loop: FrameLoop;
  /** The settle tempo, per second ({@link SETTLE_TEMPO}); default `SETTLE_TEMPO.default`. */
  readonly omega?: number;
  /** The frame phase the items step and draw in; default `"layout"`. */
  readonly phase?: Phase;
  /** Where an appearing item grows from, as a share of its size ({@link popIn}'s `from`); default 0.87. */
  readonly popFrom?: number;
  /**
   * Reduced motion: read on every new target and every show or hide. While true an item is placed on its new
   * target at once (no glide) and appears or disappears at once (no fade). A boolean, or the host's query (such as
   * the reduced-motion media query). Default false.
   */
  readonly reducedMotion?: boolean | (() => boolean);
  /**
   * Batched drawing: every item that changed is drawn in one pass per frame, after the items step: each one's
   * drawable, then this, once, with all of their frames. Changes made between frames (a new target, a hold) are
   * drawn on the next frame, or now by {@link LayoutMotion.flush}. Without it, each item is drawn as it changes.
   */
  readonly onDraw?: (batch: readonly DrawEntry[]) => void;
  /**
   * Called when frames start running (true) and when they stop (false: nothing moves any more), once per change, and
   * with false on `dispose` while they run. The one way to learn that the layout is idle; a test awaits
   * {@link LayoutMotion.idle} instead.
   */
  readonly onActiveChange?: (active: boolean) => void;
}

/**
 * Layout motion: items with an id and a target rect, each settled to its place on one shared frame loop.
 *
 * Give an item a new place ({@link LayoutItem.moveTo}) and it glides there from wherever it is drawn: the window
 * motion rules of `values/` (settle, reveal, popIn) applied to every item at once. The loop runs only while
 * something moves, or a task asks for frames, and stops by itself.
 *
 * A rect placed by a jump glides on only once it is seen: a frame of the loop has ended after it reached the screen
 * (see {@link LayoutItem}). An unbatched jump asks the loop for that one frame as a task, once per burst of jumps:
 * `loop.active` and the loop's queue count show it, as they show any scheduled task, but it is not a movement, so
 * `onActiveChange` is not called and {@link LayoutMotion.idle} does not wait for it. "Seen" is the clock's word: a
 * frame is the clock's statement that what was drawn before it ended is now presented (`ClockPort.requestFrame`).
 *
 * Three statements reach it: `jumpTo` and `add` say "be here", and motion checks them; `hold` and `glideFrom` say "it
 * is on screen here", and motion believes them; {@link LayoutMotion.rebase} says "the frame the rects are measured in
 * moved, and nothing moved on screen", and motion changes its numbers and nothing else.
 *
 * It only animates the rects it is given: which items move where, and when, is the caller's layout.
 */
export interface LayoutMotion {
  /**
   * Add an item drawn by `drawable`, at `at`, shown (or gone: `{ shown: false }`). Its content is laid out at once.
   * `jumpTo` and `add` say "be here", and motion checks them; `hold` and `glideFrom` say "it is on screen here", and
   * motion believes them: a target given before a frame has seen `at` is a jump. {@link LayoutMotion.rebase} says
   * "the frame moved, and nothing moved on screen", and changes no seen-ness. To animate an entrance, add it at its
   * place and {@link LayoutItem.glideFrom} where it comes from.
   */
  add(id: string, drawable: Drawable, at: Rect, options?: { readonly shown?: boolean }): LayoutItem;
  get(id: string): LayoutItem | undefined;
  /** Stop moving an item (its drawable is not touched again). */
  remove(id: string): void;
  /** Remove every item whose id is not in `ids` (the ones that left the layout). */
  retain(ids: Iterable<string>): void;
  /**
   * With {@link LayoutMotionOptions.onDraw}: draw the items changed since the last frame now, outside the loop. A
   * host calls it right after it commits a new layout, so the next paint shows every item where it is drawn, not a
   * frame at its new box. Without batching each item is already drawn as it changes, and it does nothing. It hands
   * the batch to the host but ends no frame: a jump flushed and then given a target still jumps.
   */
  flush(): void;
  /**
   * The frame the rects are measured in moved by (`dx`, `dy`) on screen, and nothing moved on screen: the third
   * statement, beside "be here" (`jumpTo`, `add`) and "it is on screen here" (`hold`, `glideFrom`). Motion subtracts
   * (`dx`, `dy`) from every item's drawn rect, target and box (a glide's start and goal with them) and changes nothing
   * else: each item keeps its velocity, its appearance (shown, showing, the fade) and whether a jumped rect has been
   * seen, in both directions. A host whose container moves on screen in a commit (a bar appears above the items)
   * calls it with the container's move, then gives its new targets as usual: every item stays where it is on screen
   * and glides on from there.
   *
   * It is the caller's word, like `hold`: motion cannot check that the frame moved. Never use it to move items: a
   * rebase with no matching move of the frame moves every item on screen with no glide, and still counts it as seen.
   * It comes first in a commit: every rect given after it is in the new frame. A host's own {@link LayoutTask} that
   * keeps rects of the frame rebases them itself; motion holds none of a task's state. Likewise, a host holding rects
   * through {@link holdItem} (the pointer's, a slot) gives them again in the new frame.
   *
   * Each moved box reaches its drawable through `layOut` (the same size at a new place), and each item is drawn in
   * the same paint: unbatched, at once; batched, the items are marked changed and the loop is asked for one write as a
   * task (as for the frame after an unbatched jump), not a movement: `onActiveChange` is not called and `idle()` does
   * not wait for it. A host may still `flush()` right after its commit. The same paint holds for a call from the
   * host's commit, not from inside `onDraw`.
   *
   * `except`: ids of items not measured in that frame (an item drawn in a layer of a frame that did not move); they
   * are left untouched. Unknown ids are ignored. A number that is not finite reads as 0, and (0, 0) does nothing at
   * all. Reduced motion changes nothing: a rebase is not a glide.
   */
  rebase(dx: number, dy: number, options?: { readonly except?: Iterable<string> }): void;
  readonly items: ReadonlyMap<string, LayoutItem>;
  /** Run `task` on every frame, before the items step; returns how to stop it. */
  task(task: LayoutTask): () => void;
  /** Call `listener` on every frame, after the items have stepped and been drawn; returns how to stop it. */
  onFrame(listener: (frame: FrameInfo) => void): () => void;
  /** Make sure at least one more frame runs (a task has something to do). */
  wake(): void;
  /** Set the tempo for every item (and the ones added later). */
  configure(config: { readonly omega?: number }): void;
  /**
   * Resolves once nothing moves (at once if nothing does): for a test. A host learns it from
   * {@link LayoutMotionOptions.onActiveChange}. Right after a jump it resolves at once, before the frame that sees the
   * jump: a target given then is still a jump. A test that means "drawn and seen" runs a frame (`clock.frame()`).
   */
  idle(): Promise<void>;
  /** Stop the frames and forget every item. */
  dispose(): void;
}

/** Create the {@link LayoutMotion} for one surface. */
export function createLayoutMotion(options: LayoutMotionOptions): LayoutMotion {
  const { loop } = options;
  const phase = options.phase ?? "layout";
  let omega = options.omega ?? SETTLE_TEMPO.default;
  const items = new Map<string, LayoutItem>();
  /** The items' own parts, by id: how each is stepped, drawn, retuned and rebased. */
  const parts = new Map<string, MovingItem>();
  const tasks = new Set<LayoutTask>();
  const frames = new Set<(frame: FrameInfo) => void>();
  /** Cancels the write asked for to draw a batched rebase, while it is pending. */
  let rebasing: (() => void) | null = null;
  let waiters: (() => void)[] = [];
  let stop: (() => void) | null = null;
  let woken = false;
  let ticking = false;
  let active = false;
  const reduced = (): boolean => (typeof options.reducedMotion === "function" ? options.reducedMotion() : options.reducedMotion === true);
  const { onDraw, onActiveChange } = options;
  /** Batched drawing: the items that changed since the last batch. */
  const dirty = new Set<string>();
  /**
   * Items whose drawn rect was placed by a jump and is not seen yet: the count of the loop's ended frames when the
   * rect reached the screen (unbatched: drawn at the jump; batched: written by a batch), or null while no batch has
   * written it. The loop counts a frame only after all of its phases ran, so the rect is seen once that count has
   * grown, and a target later in the same frame, in any phase or order, still jumps. The count is `framesEnded`,
   * which `resetStats()` never touches.
   */
  const unseen = new Map<string, number | null>();
  /** Cancels the frame asked for to see the unbatched jumps, while it is pending. */
  let seeing: (() => void) | null = null;
  const ended = (): number => loop.framesEnded;
  /** The one function the frame to see jumps runs, so a burst of jumps queues one task. */
  const sawFrame = (): void => {
    seeing = null;
  };
  /** A rect placed by a jump ("be here"). Under reduced motion every target is a jump already: nothing to record. */
  const jumped = (id: string): void => {
    if (reduced()) return;
    unseen.set(id, onDraw ? null : ended());
    if (!onDraw && !seeing) seeing = loop.schedule("write", sawFrame);
  };
  const isUnseen = (id: string): boolean => {
    const at = unseen.get(id);
    if (at === undefined) return false;
    if (at === null || at === ended()) return true;
    unseen.delete(id);
    return false;
  };
  /**
   * The caller says it is on screen (`hold`, `glideFrom`), or it left. When no jump is left to see, the frame asked
   * for them is cancelled, so a loop shared with other work isn't kept busy by this one.
   */
  const seen = (id: string): void => {
    unseen.delete(id);
    if (!seeing) return;
    const now = ended();
    for (const [other, at] of unseen) if (at !== null && at !== now) unseen.delete(other);
    if (unseen.size === 0) {
      seeing();
      seeing = null;
    }
  };

  const setActive = (on: boolean): void => {
    if (on === active) return;
    active = on;
    onActiveChange?.(on);
  };

  const wake = (): void => {
    woken = true;
    if (stop) return;
    stop = loop.repeat(phase, tick);
    setActive(true);
  };

  /** Draw every item that changed, then hand the batch over once. */
  function writeBatch(): void {
    if (!onDraw || dirty.size === 0) return;
    const batch: DrawEntry[] = [];
    for (const id of dirty) {
      const entry = parts.get(id)?.drawNow();
      if (entry) batch.push(entry);
      // A jumped rect reaches the screen when a batch writes it.
      if (unseen.get(id) === null) unseen.set(id, ended());
    }
    dirty.clear();
    if (batch.length > 0) onDraw(batch);
  }

  /** The one function the write asked for by a batched rebase runs, so a burst of rebases queues one task. */
  const wroteRebase = (): void => {
    rebasing = null;
    writeBatch();
  };

  function tick(frame: FrameInfo): boolean {
    let moving = woken;
    woken = false;
    ticking = true;
    for (const task of [...tasks]) if (task(frame)) moving = true;
    for (const part of [...parts.values()]) if (part.step(frame.delta)) moving = true;
    writeBatch();
    ticking = false;
    for (const listener of [...frames]) listener(frame);
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- a task or listener of this frame may wake the loop again (it sets `woken`), which the rule can't follow
    if (moving || woken) return true;
    stop = null;
    setActive(false);
    const resolve = waiters;
    waiters = [];
    for (const r of resolve) r();
    return false;
  }

  const host: ItemHost = {
    omega: () => omega,
    popFrom: options.popFrom ?? 0.87,
    reduced,
    wake,
    mark: onDraw ? (id) => dirty.add(id) : null,
    changed: () => {
      if (!ticking) wake();
    },
    jumped,
    isUnseen,
    seen,
  };

  function add(id: string, drawable: Drawable, at: Rect, opts: { readonly shown?: boolean } = {}): LayoutItem {
    if (items.has(id)) throw new Error(`layout motion: item "${id}" is already added (remove it first)`);
    const part = createItem(host, id, drawable, at, opts.shown !== false);
    parts.set(id, part);
    part.place();
    items.set(id, part.item);
    // Placed at once: an add says "be here", like a jump.
    jumped(id);
    return part.item;
  }

  function remove(id: string): void {
    items.delete(id);
    parts.delete(id);
    dirty.delete(id);
    seen(id);
  }

  return {
    add,
    get: (id) => items.get(id),
    remove,
    retain(ids) {
      const keep = new Set(ids);
      for (const id of [...items.keys()]) if (!keep.has(id)) remove(id);
    },
    flush: writeBatch,
    rebase(dx, dy, opts = {}) {
      const x = Number.isFinite(dx) ? dx : 0;
      const y = Number.isFinite(dy) ? dy : 0;
      if (x === 0 && y === 0) return;
      const except = new Set(opts.except ?? []);
      let moved = false;
      for (const [id, part] of parts) {
        if (except.has(id)) continue;
        part.rebase(x, y);
        moved = true;
      }
      // Batched: written in this paint. A frame's own tick writes them; else one write is asked for, a task and not a
      // movement (as the frame after an unbatched jump), so `idle()` and `onActiveChange` stay about movement.
      if (onDraw && moved && !ticking && !rebasing) rebasing = loop.schedule("write", wroteRebase);
    },
    items,
    task(task) {
      tasks.add(task);
      wake();
      return () => tasks.delete(task);
    },
    onFrame(listener) {
      frames.add(listener);
      return () => frames.delete(listener);
    },
    wake,
    configure(config) {
      if (config.omega !== undefined) omega = config.omega;
      for (const part of parts.values()) part.retune();
    },
    idle: () => (stop ? new Promise<void>((r) => waiters.push(r)) : Promise.resolve()),
    dispose() {
      stop?.();
      stop = null;
      setActive(false);
      items.clear();
      parts.clear();
      dirty.clear();
      tasks.clear();
      frames.clear();
      unseen.clear();
      seeing?.();
      seeing = null;
      rebasing?.();
      rebasing = null;
      const resolve = waiters;
      waiters = [];
      for (const r of resolve) r();
    },
  };
}
