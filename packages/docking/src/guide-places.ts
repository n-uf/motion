/**
 * The place a guide mark stands for, and the names a spot's place goes by in marks: how `guides()` finds the marks of the
 * place a pointer holds (internal to the package; a mark's id is `<lane>/<kind>/<name>`, a spot's `<lane>/<zone>/<name>`).
 */

/** `s` less its pieces' suffixes: a cut piece (`~c1`, `~l1`), a second box (`~2`), a refused stretch's piece (`#1`), in any order. */
export const withoutPieces = (s: string): string => s.replace(/(?:~[cl]?\d+|#\d+)+$/, "");

/**
 * The place a mark stands for: its id less its lane, its kind and its pieces' suffixes. A striped end (`hatch`) is its
 * place's box's, so it goes by the place too (`:before` / `:after` name the box's end).
 */
export function placeOf(id: string, lane: string): string {
  const rest = id.slice(lane.length + 1);
  const name = withoutPieces(rest.replace(/^(line|box|hatch)\//, ""));
  return rest.startsWith("hatch/") ? withoutPieces(name.replace(/:(before|after)$/, "")) : name;
}

/** The names a spot's place goes by in marks: a lone emptied column's `^|$`; else its id less lane, zone and a sliding/pitched suffix, or whole (a new column's, a side-bar boundary's, a rail's). */
export function placeKeys(spot: string, lane: string): string[] {
  if (spot === `${lane}/start`) return ["^|$"];
  const stripped = spot.replace(/@(?:slide|end|home|\d+)$/, "");
  const local = spot.slice(lane.length + 1).replace(/^(start|end)\//, "").replace(/@(?:slide|end|home|\d+)$/, "");
  return stripped === spot ? [local, spot] : [local, stripped, spot];
}
