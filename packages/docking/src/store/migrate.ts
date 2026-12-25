/**
 * What a store of version 1 may still have from before, read into today's shape. Schema version 1 covers every shape
 * listed here for as long as it is read: a browser's stored layout is never lost to a field that was renamed.
 *
 * - `floatSize` on an item: its one float size, from before sizes were kept per orient (`floatSizes`).
 */
import type { Size } from "@n-uf/placement";
import { withFloatSizes } from "../changes";
import { declaresFloatSizes, floatOrientOf } from "../helpers";
import type { DockFloat, DockItem } from "../model";
import { isObject, isSize } from "./write";

/** A stored item's old single float size: null where it has one that can't be used, undefined where it has none. */
export function oldFloatSize(stored: Readonly<Record<string, unknown>>): Size | null | undefined {
  const v = stored.floatSize;
  if (v === undefined) return undefined;
  return isObject(v) && isSize(v.width) && isSize(v.height) ? { width: v.width, height: v.height } : null;
}

/**
 * Each old single `floatSize` (`sizes`, by item) as the size for the orient its float is in (the item's own where it
 * floats nowhere), written into `items`, unless the store gives that orient a size of its own. On a float whose store
 * declares no `floatSizes` it is dropped: such a float is framed at its stored rect, which a size would replace. A docked
 * item keeps it for its next float-out. Read once the floats are.
 */
export function migrateFloatSizes(items: Record<string, DockItem>, floats: readonly DockFloat[], sizes: ReadonlyMap<string, Size>): { readonly migrated: string[]; readonly dropped: string[] } {
  const migrated: string[] = [];
  const dropped: string[] = [];
  for (const [id, size] of sizes) {
    const it = items[id]!;
    const float = floats.find((f) => f.id === id);
    if (float && !declaresFloatSizes(it)) {
      dropped.push(`item:${id}:floatSize`);
      continue;
    }
    const orient = float?.orient ?? floatOrientOf(it);
    if (it.floatSizes?.[orient]) continue;
    items[id] = withFloatSizes(it, { orient, size });
    migrated.push(`item:${id}:floatSize`);
  }
  return { migrated, dropped };
}
