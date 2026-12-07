- `guides(frame)`, **under `placeGuides: "all"` home is one place, drawn once** (behavior change). Every place of the frame
  gets one guide and home is one place: its emptied column's box where the lift emptied the column, else the held panel's
  own slot, shown as home. It was drawn on one side of the held panel only: with the pointer over the lane next to home
  the guide stood for the landing the pointer would take, which is the held panel's own slot, and was cut away by it (an
  emptied column's box was missing for good). The guide of home is now the screen's whichever way the pointer moves, and
  is never cut by the landing it stands for. The lines on either side of the held panel's own slot are not places and
  are drawn on neither side.
- `guides(frame)`, **under Near** (`placeGuides: "near"` and `"all"` alike; behavior change): a lane named with the held
  item's own place (home) is no longer the Near lane, so it no longer cuts the other lanes' marks where they meet it. Where
  the lanes' marks meet, the other lane's are not cut for it. Over the host-shaped, document and toolbar windows tried
  (60,117 frames per mode), the Near change moved no other lane's guide; it changed only home's own guide. The 631 panel
  frames whose guides of other places changed, and 144 of the frames whose home guide changed, belong to the entry below
  (a line along a lane), not to this one.
- `guides(frame)`: **the place the pointer holds has no guide in Outline** (behavior change). Where the room is not open
  (`room: false`, the window drawn at rest) the held place's guide was cut by the landing's rect, but the landing lies in
  the layout the drop makes, not in the window at rest, so the guide stayed and the place was drawn twice, as the
  landing and as a line or box at its place at rest. It is now dropped by its place.
- `lanes()` / `guides()`: **a line along a lane takes no room from a box**. A column's own line (zero thick across the
  lane, as long as the lane) cut a box in the same column away whole when the pointer stood on it; at that one pixel
  column the box of a place, home's too, vanished. A cut that is a line along the lane's axis is an edge, not room.
  Over the same windows it changed other places' guides in 631 of 50,295 panel frames (none on toolbar windows) and home's
  guide in 144 of them.
