- **Fixed: two new-column lines beside one column were one lane.** Where a new-column line lay on either side of one
  column, the two could share a lane, and a release on one line could open the column the other line offers. Each line
  is now its own lane and lands what `targets()` offers.
- **Changed: new-column lane and spot ids.** A new column's lane id and spot id now name the stage side, the seen column
  the line lies beside and which side of it. Before, they came from a ring count and could name another column, the
  wrong side or a shared fallback. Ids that already named the right column and side are unchanged. `column:<side>:$` now
  means only a side's one line with no column seen beside it; it was the shared fallback. A host that reads these ids
  by value should check them.
- **Changed: a new column's lane is hit on its line only.** `lanes()` reported a new column's lane over the whole place
  its box lands on, so two lanes lay over an open column beside a new-column line. The lane's hit rect is now its line's
  zone. Marks are unchanged. A pointer resting in an open column no longer holds the new column's lane; the line is
  entered on the line.
- **Added: `DockLane.hits`.** Where a lane is hit, as one or more rects inside its `rect`, which stays where the lane is
  drawn. For most lanes `hits` is `[rect]`. A host that hit-tests lanes itself should read `hits`.
- **Changed: `nearGuideIssues` measures a Near guide's reach to where the lane is hit (its `hits`).**
