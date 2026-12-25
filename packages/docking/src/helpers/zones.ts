/** Zones: which zones an edge has and which of them take a kind, and the zone an item lies in on an edge. */
import { DEFAULT_HIT_BAND, ZONES, type DockEdge, type DockItem, type DockState, type Kind, type Zone, type ZoneAccepts } from "../model";

/** What the zone tests read of an edge (or a column template): what it takes, per zone, and the zones it has. */
export type ZoneDecl = { readonly accepts: readonly Kind[]; readonly zoneAccepts?: ZoneAccepts; readonly zones?: readonly Zone[] };

/**
 * The zones an edge has (`DockEdge.zones`), in order: all three unless it lists some. Entries that aren't zones, and
 * repeats, are ignored; a list with no zone in it counts as none given (all three).
 */
export const zonesOf = (edge: { readonly zones?: readonly Zone[] }): readonly Zone[] => {
  if (edge.zones === undefined) return ZONES;
  const has = ZONES.filter((z) => edge.zones!.includes(z));
  return has.length > 0 ? has : ZONES;
};

/**
 * Whether `edge` takes kind `kind` in `zone`: a zone the edge has (`zones`), its `accepts`, narrowed by `zoneAccepts`
 * when given (a zone not listed takes nothing).
 */
export const zoneTakes = (edge: ZoneDecl, zone: Zone, kind: Kind): boolean =>
  edge.accepts.includes(kind) && (edge.zones === undefined || zonesOf(edge).includes(zone)) && (edge.zoneAccepts === undefined || !!edge.zoneAccepts[zone]?.includes(kind));

/** The zones of `edge` that take `kind`, in order. */
export const zonesTaking = (edge: ZoneDecl, kind: Kind): Zone[] => ZONES.filter((z) => zoneTakes(edge, z, kind));

/**
 * Whether `edge` takes `kind` anywhere: its `accepts` lists it and at least one of its zones takes it (`zoneTakes`). An
 * edge whose zones take nothing for the kind (`zoneAccepts: {}`) takes it nowhere, exactly as one whose `accepts` lacks
 * it: the one test drop targets and refusals ask. The stored form and `readDockState` keep reading `accepts` itself.
 */
export const edgeTakes = (edge: ZoneDecl, kind: Kind): boolean => zonesTaking(edge, kind).length > 0;

/**
 * How a gap's hit runs over `edge`'s open panels (`DockEdge.hitBand`): its own, else, for a dynamic column or side bar,
 * its side's template's (`ColumnTemplate.hitBand`, `SideBarTemplate.hitBand`), else {@link DEFAULT_HIT_BAND}.
 */
export const hitBandOf = (state: DockState, edge: DockEdge): number | "middle" =>
  edge.hitBand ??
  (edge.side === "left" || edge.side === "right"
    ? edge.column === true
      ? state.columns?.[edge.side]?.hitBand
      : edge.sideBar === true
        ? state.sideBars?.[edge.side]?.hitBand
        : undefined
    : undefined) ??
  DEFAULT_HIT_BAND;

export const zoneOf = (item: DockItem | undefined): Zone => (item?.align === "center" || item?.align === "end" ? item.align : "start");

/**
 * The zone `item` lies in on `edge`: its own (`align`) where the edge takes its kind there, else the first zone that
 * does; one the edge takes nowhere, in its own. A fixed item lies in its own where the edge has that zone (`zones`),
 * else in the edge's first zone, as a movable item lies in a zone the edge has. The item's zone is its own fact, not the edge's: this is where it is laid out and targeted, while its stored `align`
 * stays as it was, so it is back in its own zone on an edge that takes it there.
 */
export function zoneIn(edge: DockEdge, item: DockItem): Zone {
  const own = zoneOf(item);
  if (item.fixed) {
    const has = zonesOf(edge);
    return has.includes(own) ? own : (has[0] ?? own);
  }
  if (zoneTakes(edge, own, item.kind)) return own;
  return zonesTaking(edge, item.kind)[0] ?? own;
}

/**
 * Whether a drop on `edge` names a zone for `kind`: the edge offers a choice, more than one of its zones taking the
 * kind. Only then does the zone a drop gives become the item's `align`; on a one-zone edge (a rail that takes the kind
 * at its start only) the item keeps its own, and lies in that one zone there (`zoneIn`).
 */
export const namesZone = (edge: ZoneDecl, kind: Kind): boolean => zonesTaking(edge, kind).length > 1;
