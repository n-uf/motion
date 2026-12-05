- **Changed (breaking in behavior, not in types):** strips are read from the frame on screen; places from the basis's
  map. Before: "Off that frame's rails the hold is the basis's map (its own rails take no place)", so on the base basis a
  rail of the base let any hold go, also where the frame on screen (the lift at home, `after(held)` for a place) paints
  no strip there: a press on home over a strip of the base that the lift does not paint let home go. Now: "Off that
  frame's rails the hold is the basis's map (the rails that take no place are those of the frame drawn for the hold)".
  A rail of the base the frame does not paint plays no part: a hold inside its own keep stays, and the place is the
  map's, so such a press stays home. A painted strip keeps the hold and is named, as before; with nothing held the frame
  is the base, so its strips still take no drop, and `placeAt(point)` still gives null on them. The lift basis is
  unchanged. Only a host with folds (`TilingDragOptions.fold`) can see this.
- **Changed:** the zone map under `placeAt`, `hold` and `read` reads no rail; only the frame drawn for the hold does.
  So `read(frame, point).refused` follows the same rule: at a point on a rail of the base that the frame drawn for the
  hold does not paint, a read that holds nothing names the refused place under the pointer in `refused`, as anywhere
  off a painted strip (before, it was null on every rail of the base).
