/**
 * A rail's » (both rail kinds: a side's rail strip and a column drawn as a rail). Docking takes each panel's forms up to
 * its tile and appends its own » form, so a tile that doesn't fit steps into the rail's » as a bar's items do, by the
 * stack solver's own give-way. The » form takes its member's tile's level and ranks after every drawn form of the stack:
 * among members of one level and one priority, nothing goes into the » while one of them can still take a shorter drawn
 * form, and a pin or a priority moves its own item and nothing else.
 */
import { formLevel, formMenu, formRail, formRank, type StackForm } from "@n-uf/placement/stack";

/**
 * The rank of a rail's » form, before an item's priority: one more than the largest rank (`formRank`) of any form that
 * isn't a menu form among `forms` (every item of the stack, as the host gives them, at every level); 1 when there is
 * none. With no ranks set it is 1, so every title steps down to its tile first; in a column drawn as a rail with toolbars
 * at the control ladder's ranks it is 501, after their fold (500) and before their own menu form (600): panel tiles go
 * into the » before toolbars.
 *
 * `forms` carry no priority: docking adds an item's priority itself, so it passes the forms without it (a side's rail the
 * host's forms, a column drawn as a rail its forms less the priority it added), and adds the item's own priority to its
 * » form after. A pin is a form's `level`, never part of its rank, so it can't reach this number either: pinning or
 * prioritising one item changes no other item's » rank. Any finite rank is read as it is, negative included, so adding
 * one number to every rank of a stack moves this one with them and changes no layout.
 */
export function railMenuRank(forms: Iterable<readonly StackForm[]>): number {
  let top: number | undefined;
  for (const list of forms) for (const f of list) if (!formMenu(f)) top = Math.max(top ?? -Infinity, formRank(f));
  return (top ?? 0) + 1;
}

/**
 * The » form docking appends after a rail member's tile, at `rank` and at the tile's level (so a pinned member goes into
 * the » only after the members of a lower level): no room of its own, the rail's » entry stands for it.
 */
export const railMenuForm = (rank: number, tile?: StackForm): StackForm => {
  const level = tile ? formLevel(tile) : 0;
  return { kind: "menu", main: { min: 0, natural: 0 }, cross: { natural: 0 }, rank, ...(level > 0 ? { level } : {}) };
};

/** The index of `forms`' tile at or after `from`: its first rail form that isn't a title, or -1. */
export const tileFrom = (forms: readonly StackForm[], from: number): number => forms.findIndex((f, k) => k >= from && formRail(f) && f.title !== true);
