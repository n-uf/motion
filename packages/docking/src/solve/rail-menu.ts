/**
 * A rail's » (both rail kinds: a side's rail strip and a column drawn as a rail). Docking takes each panel's forms up to
 * its tile and appends its own » form, so a tile that doesn't fit steps into the rail's » as a bar's items do, by the
 * stack solver's own give-way. The » form ranks after every drawn form of the stack within one level: nothing goes into
 * the » while something can still take a shorter drawn form, and a pin or a priority moves its own item and nothing else.
 */
import { RANK_LEVEL, formMenu, type StackForm } from "@n-uf/placement/stack";
import { finite } from "./order";

/** A rank within its level: the pins (`RANK_LEVEL` per level) left out. */
const withinLevel = (rank: number | undefined): number => {
  const r = finite(rank ?? 0, 0);
  return ((r % RANK_LEVEL) + RANK_LEVEL) % RANK_LEVEL;
};

/**
 * The rank of a rail's » form, before an item's priority: one more than the largest rank within its level of any form
 * that isn't a menu form among `forms` (every item of the stack, as the host gives them). With no ranks set it is 1, so
 * every title steps down to its tile first; in a column drawn as a rail with toolbars at the control ladder's ranks it is
 * 501, after their fold (500) and before their own menu form (600): panel tiles go into the » before toolbars.
 */
export function railMenuRank(forms: Iterable<readonly StackForm[]>): number {
  let top = 0;
  for (const list of forms) for (const f of list) if (!formMenu(f)) top = Math.max(top, withinLevel(f.rank));
  return top + 1;
}

/** The » form docking appends after a rail member's tile, at `rank`: no room of its own, the rail's » entry stands for it. */
export const railMenuForm = (rank: number): StackForm => ({ kind: "menu", main: { min: 0, natural: 0 }, cross: { natural: 0 }, rank });

/** The index of `forms`' tile at or after `from`: its first rail form that isn't a title, or -1. */
export const tileFrom = (forms: readonly StackForm[], from: number): number => forms.findIndex((f, k) => k >= from && f.kind === "rail" && f.title !== true);
