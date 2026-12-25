/**
 * The known failures of the one-layout sweep (`./one-layout-sweep.test.ts` and `./one-layout-rail-check`), by case name. The
 * sweep fails on a failure not listed here and on a listed one that passes (it flipped: take it off the list).
 */

/** The clause of "one answer over a rail" (`./one-layout-rail-check`), as its cases are named here. */
export const RAIL = "one answer over a rail";

/**
 * Each is named `<clause> | <window> | <lane, spot or place> | <mode>`. The sweep landed with 165 (#41:
 * hull 118, corner 47), all flipped by the one-layout change (a held frame drawn from `after(held)`). A new known
 * failure goes here by name until it is fixed. A case of "one answer over a rail" is named
 * `<clause> | <window> | <held> at x <x>, y <first> to <last> (<points>) | targets <its answer>, lanes <theirs>`: each
 * run of sampled points down one line that disagree the same way, so a run that grows or shrinks is a new name.
 */
const PENDING: readonly string[] = [];

/** The known failures of one clause. */
export const pendingIn = (clause: string): string[] => PENDING.filter((k) => k.startsWith(`${clause} | `));
/** The held frames' known failures: all but the rail's. */
export const pendingHeld = PENDING.filter((k) => !k.startsWith(`${RAIL} | `));
