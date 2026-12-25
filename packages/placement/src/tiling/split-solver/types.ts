/** The shapes of the split tree's solver. Types only; see ./index. */
import type { PlacementLayout } from "../../solver";
import type { SplitLayout } from "../layout";
import type { PaneRegionOptions } from "../regions";
import type { TilingHeld } from "../tree";

/** A place of a tiling drag that is not home: a swap, a side, or a join. */
export type SplitPlace<K> = Exclude<TilingHeld<K>, { readonly kind: "home" }>;

/**
 * The region options the zones read: the center's share of each pane axis (`center`, or `centerX` / `centerY`), its floor
 * and the pixel grid. The sides and a run neighbor's share are the zones' own, and the hold is the hit's.
 */
export type TilingHitRegions = Pick<PaneRegionOptions, "center" | "centerX" | "centerY" | "centerMin" | "pixelRatio">;

/** How a split tree's places lie on its panes. */
export interface SplitZoneOptions<K> {
  /** The pane regions (`TilingHitRegions`). */
  readonly regions?: TilingHitRegions;
  /** A pane's key in target and place ids and in the arrangement; default `String`. Keys must be unique across panes. */
  readonly key?: (pane: K) => string;
  /** A run neighbor's swap across the run, a share of its extent there (default 0.56): each side strip is half the rest. */
  readonly neighborSwap?: number;
}

/** A split tree's layout as a drag reads it: `layoutSplitTree`'s, its spines read as painted. */
export interface SplitPlacementLayout<K> extends SplitLayout<K>, PlacementLayout<K> {
  readonly panes: SplitLayout<K>["panes"];
  /** Under a fold, the order the layout was made with; empty without one. */
  readonly order: readonly K[];
}
