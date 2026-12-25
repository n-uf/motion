import type { FrameInfo, FrameLoop, FrameLoopOptions, FrameStats, FrameTask, Phase, RepeatingTask, ScheduleOptions } from "./types";

/** {@link Phase} in run order. */
export const PHASES: readonly Phase[] = ["input", "update", "layout", "write"];

const PHASE_INDEX: Readonly<Record<Phase, number>> = { input: 0, update: 1, layout: 2, write: 3 };

interface Job {
  readonly task: FrameTask;
  readonly deferrable: boolean;
  cancelled: boolean;
}

interface Repeater {
  readonly task: RepeatingTask;
  alive: boolean;
}

/** Create a frame loop on `options.clock`. */
export function createFrameLoop(options: FrameLoopOptions): FrameLoop {
  const clock = options.clock;
  const budget = options.budget ?? 10;
  const frameInterval = options.frameInterval ?? 1000 / 60;
  const maxDelta = options.maxDelta ?? 64;
  const maxRounds = options.maxRounds ?? 8;
  const onError = options.onError;
  const onOverBudget = options.onOverBudget;

  const queues = [new Map<FrameTask, Job>(), new Map<FrameTask, Job>(), new Map<FrameTask, Job>(), new Map<FrameTask, Job>()];
  const carried: Job[][] = [[], [], [], []];
  const repeaters: Repeater[][] = [[], [], [], []];
  const schedulers: ((run: () => void) => void)[] = [];
  let liveRepeaters = 0;
  let handle: number | null = null;
  let running = false;
  let current = -1;
  let lastTime: number | null = null;
  let index = 0;
  let frameStart = 0;
  let disposed = false;
  let frameError: { error: unknown } | null = null;
  let framesEnded = 0;

  let frameCount = 0;
  let overBudget = 0;
  let deferred = 0;
  let errors = 0;
  let lastFrame = 0;
  let longestFrame = 0;
  let totalTime = 0;
  const perPhase = [0, 0, 0, 0];

  const queuedCount = (): number => {
    let count = 0;
    for (let p = 0; p < 4; p++) count += queues[p]!.size + carried[p]!.length;
    return count;
  };

  const hasWork = (): boolean => liveRepeaters > 0 || queuedCount() > 0;

  const request = (): void => {
    if (handle !== null || running || disposed) return;
    handle = clock.requestFrame(runFrame);
  };

  /** Drop a requested frame that has nothing left to do. */
  const releaseIfIdle = (): void => {
    if (running || handle === null || hasWork()) return;
    clock.cancelFrame(handle);
    handle = null;
    lastTime = null;
  };

  const report = (error: unknown, phase: number): void => {
    errors++;
    if (onError !== undefined) {
      onError(error, PHASES[phase]!);
    } else if (frameError === null) {
      frameError = { error };
    }
  };

  const drain = (phase: number, info: FrameInfo): void => {
    const queue = queues[phase]!;
    for (let round = 0; queue.size > 0 && round < maxRounds; round++) {
      const jobs = Array.from(queue.values());
      queue.clear();
      for (let i = 0; i < jobs.length; i++) {
        const job = jobs[i]!;
        if (job.cancelled) continue;
        if (job.deferrable && clock.now() - frameStart >= budget) {
          carried[phase]!.push(job);
          deferred++;
          continue;
        }
        try {
          job.task(info);
        } catch (error) {
          report(error, phase);
        }
      }
    }
  };

  const runRepeaters = (phase: number, info: FrameInfo): void => {
    const list = repeaters[phase]!;
    // New repeaters pushed during the pass run in this pass too.
    for (let i = 0; i < list.length; i++) {
      const repeater = list[i]!;
      if (!repeater.alive) continue;
      let keep: boolean | void;
      try {
        keep = repeater.task(info);
      } catch (error) {
        report(error, phase);
        keep = false;
      }
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- the task may have stopped itself (its stop sets `alive`), which the rule can't follow
      if (keep === false && repeater.alive) {
        repeater.alive = false;
        liveRepeaters--;
      }
    }
    let kept = 0;
    for (let i = 0; i < list.length; i++) {
      const repeater = list[i]!;
      if (repeater.alive) list[kept++] = repeater;
    }
    list.length = kept;
  };

  /** Put deferred jobs back at the front of their queues for the next frame. */
  const restoreCarried = (): void => {
    for (let p = 0; p < 4; p++) {
      const jobs = carried[p]!;
      if (jobs.length === 0) continue;
      const queue = queues[p]!;
      const later = Array.from(queue.values());
      queue.clear();
      for (const job of jobs) if (!job.cancelled) queue.set(job.task, job);
      for (const job of later) if (!queue.has(job.task)) queue.set(job.task, job);
      jobs.length = 0;
    }
  };

  function runFrame(): void {
    handle = null;
    if (disposed) return;
    const time = clock.now();
    const delta = lastTime === null ? frameInterval : Math.min(Math.max(time - lastTime, 0), maxDelta);
    lastTime = time;
    frameStart = time;
    const info = {
      time,
      delta,
      index: index++,
      phase: PHASES[0]!,
      budget,
      elapsed: (): number => clock.now() - frameStart,
      remaining: (): number => budget - (clock.now() - frameStart),
    };
    running = true;
    try {
      for (let p = 0; p < 4; p++) {
        current = p;
        info.phase = PHASES[p]!;
        const phaseStart = clock.now();
        drain(p, info);
        runRepeaters(p, info);
        drain(p, info);
        perPhase[p] = clock.now() - phaseStart;
      }
    } finally {
      running = false;
      current = -1;
    }
    restoreCarried();
    const took = clock.now() - frameStart;
    framesEnded++;
    frameCount++;
    lastFrame = took;
    totalTime += took;
    if (took > longestFrame) longestFrame = took;
    if (took > budget) {
      overBudget++;
      if (onOverBudget !== undefined) onOverBudget(stats());
    }
    if (hasWork()) request();
    else lastTime = null;
    if (frameError !== null) {
      const { error } = frameError;
      frameError = null;
      throw error;
    }
  }

  const stats = (): FrameStats => ({
    frames: frameCount,
    overBudget,
    deferred,
    errors,
    lastFrame,
    longestFrame,
    meanFrame: frameCount === 0 ? 0 : totalTime / frameCount,
    perPhase: { input: perPhase[0]!, update: perPhase[1]!, layout: perPhase[2]!, write: perPhase[3]! },
    repeating: liveRepeaters,
    queued: queuedCount(),
  });

  const schedule = (phase: Phase, task: FrameTask, scheduleOptions?: ScheduleOptions): (() => void) => {
    if (disposed) return () => {};
    const queue = queues[PHASE_INDEX[phase]]!;
    let job = queue.get(task);
    if (job === undefined) {
      job = { task, deferrable: scheduleOptions?.deferrable ?? false, cancelled: false };
      queue.set(task, job);
      request();
    }
    const scheduled = job;
    return () => {
      if (scheduled.cancelled) return;
      scheduled.cancelled = true;
      if (queue.get(task) === scheduled) queue.delete(task);
      releaseIfIdle();
    };
  };

  const loop: FrameLoop = {
    clock,
    budget,
    get active() {
      return running || handle !== null;
    },
    get phase() {
      return current < 0 ? null : PHASES[current]!;
    },
    get framesEnded() {
      return framesEnded;
    },
    schedule,
    repeat(phase, task) {
      if (disposed) return () => {};
      const repeater: Repeater = { task, alive: true };
      repeaters[PHASE_INDEX[phase]]!.push(repeater);
      liveRepeaters++;
      request();
      return () => {
        if (!repeater.alive) return;
        repeater.alive = false;
        liveRepeaters--;
        releaseIfIdle();
      };
    },
    scheduler(phase) {
      const p = PHASE_INDEX[phase];
      let made = schedulers[p];
      if (made === undefined) {
        made = (run) => {
          schedule(phase, run);
        };
        schedulers[p] = made;
      }
      return made;
    },
    frames(phase) {
      let next = 1;
      const pending = new Map<number, () => void>();
      return {
        requestFrame(callback) {
          const id = next++;
          const task = (): void => {
            pending.delete(id);
            callback();
          };
          pending.set(id, schedule(phase, task));
          return id;
        },
        cancelFrame(id) {
          const cancel = pending.get(id);
          if (cancel === undefined) return;
          pending.delete(id);
          cancel();
        },
      };
    },
    stats,
    resetStats() {
      frameCount = 0;
      overBudget = 0;
      deferred = 0;
      errors = 0;
      lastFrame = 0;
      longestFrame = 0;
      totalTime = 0;
      perPhase.fill(0);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (handle !== null) clock.cancelFrame(handle);
      handle = null;
      for (let p = 0; p < 4; p++) {
        queues[p]!.clear();
        carried[p]!.length = 0;
        for (const repeater of repeaters[p]!) repeater.alive = false;
        repeaters[p]!.length = 0;
      }
      liveRepeaters = 0;
    },
  };
  return loop;
}
