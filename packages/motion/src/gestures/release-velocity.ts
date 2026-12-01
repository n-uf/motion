import { sampleOrder } from "../samples";

/**
 * The release velocity: how fast, and which way, a pointer was moving along one axis when its gesture ended, read from
 * its last samples. A gesture that ends in a throw (a paged swipe, a drag let go) hands it to the value that carries
 * on. It is a velocity, signed, always a number; the landing model's hand speed (a speed along the path, unsigned, for
 * judging "fast or slow", and allowed to be unknown) is a different estimate. On straight, steady motion the two read
 * the same size. Both read sample times the same way (`../samples`).
 *
 * The rule, over the samples (oldest first):
 * - **Which samples count.** One whose time or travel is not a finite number is left out; so is one stamped earlier
 *   than the newest kept, and one under 1 ms past it (the same sample: in a run of such stamps, the first 1 ms or more
 *   past the newest kept counts). Of the rest, those no more than `lookback` ms older than the newest are read, at most
 *   the newest 64.
 * - **The rest.** It is 0 when the gesture ended more than `rest` ms after the newest sample (the pointer stood still),
 *   or before it (a clock that stepped back), or when fewer than two samples are read.
 * - **The velocity** is the travel from the oldest sample read to the newest over the time between them, read over
 *   16 ms at least (a window shorter than one 60 Hz frame says little about speed), in px per ms. A result that is not
 *   a finite number is 0.
 *
 * Only the sample times decide which samples count, so a host that draws something other than the travel (a curve
 * of it) maps the travels of its samples and calls this on them: the velocity of what it draws, by the same rule.
 */

/** One sample of a moving pointer: the clock time (ms) and the travel along one axis (px). */
export interface ReleaseSample {
  readonly t: number;
  readonly travel: number;
}

/** The two numbers the release velocity reads, both ms. */
export interface ReleaseRule {
  /** The samples of the last `lookback` ms count (the window). A value that is not a number above 0 means the default; above 1000 (Infinity too) it is 1000. */
  readonly lookback: number;
  /** A gesture that ended more than `rest` ms after its newest sample ends at 0. `Infinity`: never. NaN or a value below 0 means the default. */
  readonly rest: number;
}

/** Defaults of {@link ReleaseRule}: a 50 ms window, a 100 ms rest. */
export const RELEASE_RULE: ReleaseRule = { lookback: 50, rest: 100 };

/** The shortest time the velocity is read over, ms. */
const MIN_SPAN = 16;
/** The longest window, ms. */
const LOOKBACK_MAX = 1000;
/** The most samples kept. */
const SAMPLES_MAX = 64;

/** The window a rule asks for, as the rule reads it. */
export function releaseWindowOf(lookback: number | undefined): number {
  return lookback !== undefined && lookback > 0 ? Math.min(lookback, LOOKBACK_MAX) : RELEASE_RULE.lookback;
}

function restOf(rest: number | undefined): number {
  // Infinity is no rest at all, as `flickRest: Infinity` is for the paged swipe's commit.
  return rest !== undefined && rest >= 0 ? rest : RELEASE_RULE.rest;
}

/**
 * `samples` with `sample` added by the rule's first point: unchanged (the same array) when it doesn't count, else a new
 * array with the samples more than `lookback` ms older than it dropped, at most the newest 64. Internal: the paged
 * swipe records with it, and {@link releaseVelocity} reads with it.
 */
export function addReleaseSample(samples: ReadonlyArray<ReleaseSample>, sample: ReleaseSample, lookback: number): ReadonlyArray<ReleaseSample> {
  if (!Number.isFinite(sample.t) || !Number.isFinite(sample.travel)) return samples;
  const newest = samples[samples.length - 1];
  if (newest !== undefined && sampleOrder(newest.t, sample.t) !== "next") return samples;
  let start = Math.max(0, samples.length + 1 - SAMPLES_MAX);
  while (start < samples.length && sample.t - samples[start]!.t > lookback) start += 1;
  const kept = samples.slice(start);
  kept.push({ t: sample.t, travel: sample.travel });
  return kept;
}

/**
 * The release velocity of `samples` (oldest first) for a gesture that ended at `endedAt` (ms): px of travel per ms,
 * signed like the travel. See the rule above. A value's velocity is per second: pass `releaseVelocity(…) * 1000` to
 * `set(target, { velocity })`.
 */
export function releaseVelocity(samples: ReadonlyArray<ReleaseSample>, endedAt: number, rule: Partial<ReleaseRule> = {}): number {
  const lookback = releaseWindowOf(rule.lookback);
  let read: ReadonlyArray<ReleaseSample> = [];
  for (const sample of samples) read = addReleaseSample(read, sample, lookback);
  const newest = read[read.length - 1];
  const oldest = read[0];
  if (newest === undefined || oldest === undefined || read.length < 2) return 0;
  const since = endedAt - newest.t;
  if (!(since >= 0) || since > restOf(rule.rest)) return 0;
  const v = (newest.travel - oldest.travel) / Math.max(newest.t - oldest.t, MIN_SPAN);
  return Number.isFinite(v) ? v : 0;
}
