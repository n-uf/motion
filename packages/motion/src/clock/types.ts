/** The frame loop's public types: its phases, what a task sees of a frame, its options and counters, and the loop itself. */
import type { ClockPort, FrameSource } from "./port";

/**
 * The phases of a frame, in the order they run:
 * - `input`: coalesced pointer, wheel and key samples are delivered;
 * - `update`: state changes (a gesture machine's intent, an engine transaction);
 * - `layout`: derived geometry, then motion values step toward their targets;
 * - `write`: the host writes the results out (transforms, canvas, DOM).
 */
export type Phase = "input" | "update" | "layout" | "write";

/** What a task sees of the frame it runs in. */
export interface FrameInfo {
  /** `clock.now()` when the frame started. */
  readonly time: number;
  /**
   * Ms since the previous frame, clamped to `maxDelta`. The first frame
   * after the loop was idle gets `frameInterval`, not the idle gap.
   */
  readonly delta: number;
  /** Frame counter, from 0. */
  readonly index: number;
  /** The phase running now. */
  readonly phase: Phase;
  /** The loop's frame budget in ms. */
  readonly budget: number;
  /** Ms spent in this frame so far. */
  elapsed(): number;
  /** Ms of budget left in this frame (negative when over). */
  remaining(): number;
}

/** A one-shot task. */
export type FrameTask = (frame: FrameInfo) => void;

/** A task that runs every frame; it stops when it returns `false`. */
export type RepeatingTask = (frame: FrameInfo) => boolean | void;

/** Options of {@link FrameLoop.schedule}. */
export interface ScheduleOptions {
  /**
   * May wait for a later frame when this frame is over budget. Default
   * `false`: the task runs this frame whatever the cost. Repeating tasks
   * always run.
   */
  readonly deferrable?: boolean;
}

/** Counters of a frame loop since it was created or last reset. */
export interface FrameStats {
  /** Frames run. */
  readonly frames: number;
  /** Frames that took longer than the budget. */
  readonly overBudget: number;
  /** Deferrable tasks moved to a later frame because the budget was spent. */
  readonly deferred: number;
  /** Tasks that threw. */
  readonly errors: number;
  /** Duration of the last frame in ms. */
  readonly lastFrame: number;
  /** Longest frame in ms. */
  readonly longestFrame: number;
  /** Mean frame duration in ms. */
  readonly meanFrame: number;
  /** Duration of each phase in the last frame, in ms. */
  readonly perPhase: Readonly<Record<Phase, number>>;
  /** Repeating tasks currently registered. */
  readonly repeating: number;
  /** One-shot tasks waiting for a frame. */
  readonly queued: number;
}

/** Options of `createFrameLoop`. */
export interface FrameLoopOptions {
  /** The clock: frames, time and timers all come from it. */
  readonly clock: ClockPort;
  /** Frame budget in ms. Default 10. */
  readonly budget?: number;
  /** `delta` of the first frame after the loop was idle. Default 1000/60. */
  readonly frameInterval?: number;
  /** Largest `delta` handed to tasks (a long pause doesn't make motion jump). Default 64. */
  readonly maxDelta?: number;
  /**
   * How many times one phase drains tasks that were queued for that same
   * phase while it ran (an effect that triggers another effect). The rest
   * waits for the next frame. Default 8.
   */
  readonly maxRounds?: number;
  /**
   * Called when a task throws; the frame carries on. Without it, the first
   * error of a frame is rethrown once the frame is done (and the next frame
   * is already requested). A repeating task that throws is stopped.
   */
  readonly onError?: (error: unknown, phase: Phase) => void;
  /** Called after a frame that took longer than the budget. */
  readonly onOverBudget?: (stats: FrameStats) => void;
}

/**
 * One frame loop. It requests a frame only while it has work, runs the
 * phases in order, and goes idle (no frame requested) when nothing is left.
 */
export interface FrameLoop {
  /** The clock the loop runs on. */
  readonly clock: ClockPort;
  /** The frame budget in ms. */
  readonly budget: number;
  /** Whether a frame is requested or running. */
  readonly active: boolean;
  /** The phase running now, or `null` outside a frame. */
  readonly phase: Phase | null;
  /**
   * Frames this loop has finished since it was created: a frame counts once
   * all four phases have run. {@link FrameLoop.resetStats} leaves it, so two
   * readings tell whether a frame ended between them.
   */
  readonly framesEnded: number;
  /**
   * Run `task` once in `phase`: in this frame if that phase is still ahead,
   * otherwise in the next one. Scheduling the same function again before it
   * runs does nothing. Returns a cancel function.
   */
  schedule(phase: Phase, task: FrameTask, options?: ScheduleOptions): () => void;
  /** Run `task` in `phase` every frame until it returns `false` or the returned stop is called. */
  repeat(phase: Phase, task: RepeatingTask): () => void;
  /**
   * A scheduler for `effect(fn, { schedule })`: the effect runs in `phase`,
   * at most once per frame. The same function is returned for a phase each time.
   */
  scheduler(phase: Phase): (run: () => void) => void;
  /** A {@link FrameSource} whose frames are this loop's `phase`, for a coalescer. */
  frames(phase: Phase): FrameSource;
  /** Counters since creation or the last {@link FrameLoop.resetStats}. */
  stats(): FrameStats;
  /** Zero the counters. */
  resetStats(): void;
  /** Cancel the requested frame and drop every task. The loop does nothing after this. */
  dispose(): void;
}
