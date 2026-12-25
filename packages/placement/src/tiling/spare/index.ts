/**
 * Spare room shared among panes, by water-filling in closed form: what a side takes of the spare is stored as consecutive
 * segments in one rising level (./rise), so two sides across a split take the exact level-wise maximum and two sides along
 * a split share one continuous net-aware walk (./fill). Internal: `naturalRatios` shares a split's spare with it. See
 * docs/placement.md, *Start ratios from natural sizes*.
 */
export { alongFill, capFill, firstOfRoom, fixedFill, heldFill, longerFill, paneFill, type Fill } from "./fill";
