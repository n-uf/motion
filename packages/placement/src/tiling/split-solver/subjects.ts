import { panesOf } from "../split";
import type { TilingSubject, TilingTree } from "../tree";

/** Every subject a tree offers: each pane drawn alone, each stack whole, and each member of a stack torn out of it. */
export function tilingSubjects<T, K>(tree: T, options: { readonly ops: Pick<TilingTree<T, K>, "split" | "stackOf"> }): TilingSubject<K>[] {
  const { ops } = options;
  return panesOf(ops.split(tree)).flatMap((pane): TilingSubject<K>[] => {
    const stack = ops.stackOf?.(tree, pane) ?? null;
    return stack ? [{ kind: "stack", stack }, ...stack.members.map((member): TilingSubject<K> => ({ kind: "pane", pane: member }))] : [{ kind: "pane", pane }];
  });
}
