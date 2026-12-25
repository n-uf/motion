- **Added: `@n-uf/docking/drag` and `@n-uf/docking/storage`.** The drag's exports (`dockDrag`, `lanes`, `targets`, `refusals`,
  `stops`, the grab, the target ids, the zone tests and their constants) and the stored form's (`storeDockState`,
  `readDockState`) have entries of their own.
- **Deprecated: those names on the root.** They are all still exported from `@n-uf/docking`, the same things, and leave it in
  a later release: import them from their entry. `ZONES` and `ColumnSide` stay on the root.
- **Added: `DockStateRead.migrated`.** What `readDockState` rewrote from an older stored shape (`item:<id>:floatSize`),
  always there, `[]` when nothing was. A host that finds it not empty stores the state again.
- **Removed: `floatSize` from the type `StoredDockStateItem`.** `storeDockState` never wrote it. A stored state that has it
  is still read, for as long as version 1 is.
- **Fixed: a cloned or stored layout works in `dividers`, `resizeBetween` and `resetBetween`.** Given a copy of the layout
  `solve` returned, they read a fresh solve instead, which may fold another panel than the one on screen: the divider was
  then between the wrong panels, and a resize of the right one did nothing. They now read the layout given as a value
  (`solve(state, { previous: layout })`), so a clone, or one read back from JSON, gives what the original does.
- **Fixed: no guide lies over a growing title.** The marks beside a fixed title that fills its bar were cut at its natural
  length, so a box was drawn over the grown part of it. They now read each item's drawn rect: a line at the title's end, or
  a box over the room that is there, with its striped end where the title gives way. Where drops land is unchanged.
- **Internal:** the source is split into folders of files of at most 400 lines, and the tiles and the lanes cut by one
  function (`aimOrder`).
