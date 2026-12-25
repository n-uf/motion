/**
 * The split tree laid out with no fold: what a layout reads and reports (./options), what each side needs (./needs), and
 * the walk that decides every split (./walk). `layoutSplitTree` (../tree-layout) is the public function over it. See
 * docs/placement.md, Entry: tiling.
 */
export { aimNeeds, Needs, splitNeed } from "./needs";
export {
  askOnce,
  askOnceMax,
  leastOf,
  leastSize,
  netOf,
  px,
  refuseFold,
  usable,
  type AimedSplitOptions,
  type Branch,
  type LeastSize,
  type MaxSize,
  type MinLength,
  type SplitGeometry,
  type SplitLayout,
  type SplitOptions,
} from "./options";
export { acrossOf, laySplitTree, sideBoxes, sidesOf } from "./walk";
export type { FixedLength } from "../split-decision";
