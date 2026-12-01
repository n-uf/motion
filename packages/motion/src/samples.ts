/**
 * How pointer samples are read in time, shared by every estimate of a pointer's speed (the landing model's hand speed,
 * a gesture's release velocity). Internal: not exported from any entry.
 */

/**
 * The shortest interval between two samples that is two samples, ms. A sample under it past the newest one held (a
 * release read a fraction of a millisecond after the last frame, or two timestamps of one frame) is the same sample
 * seen twice: its distance over so short a time says nothing about how fast the pointer moves.
 */
export const SAME_SAMPLE = 1;

/**
 * How a sample stamped `t` stands to the newest one held, stamped `newest` (ms): the `next` sample (at least
 * {@link SAME_SAMPLE} past it), the `same` sample (under that past it), or `behind` it (stamped earlier; times are
 * expected never to go back, so one that does is an event's time read against a frame's, or a clock that stepped back).
 * A stamp that is not a number compares as `next`: callers that can get one leave it out first.
 */
export function sampleOrder(newest: number, t: number): "next" | "same" | "behind" {
  const dt = t - newest;
  if (dt < 0) return "behind";
  return dt < SAME_SAMPLE ? "same" : "next";
}
