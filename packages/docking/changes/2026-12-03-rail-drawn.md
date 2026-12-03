- **Added:** `railDrawn(rail)`, whether a side's rail is drawn: it shows a tile or its ». A host that hides a rail when
  `segments` is empty hides its » key while every member is in the »; read `railDrawn` instead.
- **Fixed:** a rail with every member in its » was taken for no rail by the drop readers (the rail stops, their
  ownership, a new column's lane and the rail strip), so its » key was no drop band. It is now a drawn rail: one stop
  at the » entry's start, last in ring order, whose drop lands drawn or is refused, never into the ».
