/**
 * A stack no item can give way in any more and still too long (the `overflow` note, `over` px) is drawn inside its length
 * all the same (step 6 of `fitStack`). Every drawn item starts at its least, and `over` comes off in one order, each rung
 * down to 0 before the next: (1) the items that take no steps (`itemSteps` false) whose form grows share it, in proportion
 * to their least; (2) the other items that take no steps, one at a time; (3) the items that take steps, those whose form
 * grows sharing first, then the others one at a time; (4) the gaps, all alike; (5) the padding, in proportion; (6) the »
 * entry, cut to the length.
 *
 * "One at a time" is the give-way order, every key of it, read at the form the item is in: the lowest `level`, then
 * `rank`, first, unkept before kept, the item used longest ago, and only then the later in the stack (read for fixed items
 * too: alike in all three, they go from the end). Nothing the user can act on goes out of reach while something else can
 * still yield, and at most one rigid item is ever partly cut. A 0-long item keeps its gap; the » entry stays whole while
 * the length allows it, at `length - pad.end - entry` while the padding is whole. A host clips each item to its rect.
 */
import { EPS } from "../geometry";

/** What a stack's length holds besides its items: the gap between neighbors, the padding and the » entry's size. */
export interface StackSpacing {
  readonly gap: number;
  readonly start: number;
  readonly end: number;
  /** 0 with no item in the menu. */
  readonly entry: number;
}

/** The drawn items by how they yield. */
export interface SqueezeGroups {
  /** The items that take no steps: the host's reserved room. They yield first. */
  readonly reserved: readonly number[];
  /** The items that take steps. */
  readonly movable: readonly number[];
  readonly grows: (i: number) => boolean;
  /** A group in the order its items yield one at a time. */
  readonly inOrder: (group: readonly number[]) => readonly number[];
  /** How many gaps are drawn: between the drawn items and the » entry. */
  readonly gaps: number;
}

/** `size` (each drawn item at its least) shortened in place by up to `over`, and the spacing left after it. */
export function squeeze(over: number, size: Map<number, number>, spacing: StackSpacing, groups: SqueezeGroups): StackSpacing {
  const { reserved, movable, grows, inOrder, gaps } = groups;
  let { gap, start, end, entry } = spacing;
  let short = over;
  /** Elastic parts share the loss, in proportion to their least (drawn at it now): an item at 0 has nothing to give. */
  const share = (group: readonly number[]): void => {
    const have = group.reduce((s, i) => s + size.get(i)!, 0);
    if (short <= 0 || have <= EPS) return;
    const take = Math.min(short, have);
    for (const i of group) size.set(i, size.get(i)! * (1 - take / have));
    short -= take;
  };
  /** Rigid parts take it one at a time. */
  const oneByOne = (group: readonly number[]): void => {
    for (const i of inOrder(group)) {
      if (short <= 0) return;
      const take = Math.min(short, size.get(i)!);
      size.set(i, size.get(i)! - take);
      short -= take;
    }
  };
  for (const group of [reserved, movable]) {
    share(group.filter(grows));
    oneByOne(group.filter((i) => !grows(i)));
  }
  if (short > 0 && gaps > 0 && gap > 0) {
    const take = Math.min(short, gaps * gap);
    gap -= take / gaps;
    short -= take;
  }
  if (short > 0 && start + end > 0) {
    const pads = start + end;
    const take = Math.min(short, pads);
    start -= (take * start) / pads;
    end -= (take * end) / pads;
    short -= take;
  }
  if (short > 0) entry = Math.max(0, entry - short);
  return { gap, start, end, entry };
}
