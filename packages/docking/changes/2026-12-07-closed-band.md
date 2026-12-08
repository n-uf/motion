- **Fixed: a release on a closed column's band could open a new column** (26.12.15). Where a side shows no column but
  holds one that draws nothing (its panels closed, or folded into its rail with none drawn), the side's new-column
  lane (`column:<side>:$`) was hit over that column's band as well, and a release on the band's outer part could open
  a new column, depending on how the pointer came. The side's one line is now hit over its drawn box less the rail and
  less that band. On a side whose only column draws nothing, a release on that column's band, more than 12 px inside
  the band's inner side (the reach of a held lane, `exit`, at the default margins), opens no new column when the
  pointer came from beyond that inner side, rested 320 ms, moved there at 2, 8 or 120 px a frame and rested 480 ms. At
  8 and 120 px a frame, no probe of the property on the band opened a new column. Within 12 px of the inner side, a
  release at 2 px a frame can still open a new column (a pending check at 2, 6, 8.5 and 10.5 px in). Within 8 px of
  the band's outer side, where that side is not the window's edge, a release can float there (the landing model's
  depth margin). The column's
  lane, its marks and the line's drawn box are unchanged. In the strip between the band and the window's edge (an
  inset), the line is now the only lane hit, so a release there after 2 px a frame now opens a new column, as one
  after 8 or 120 px a frame already did. A slow rest on the rail place over a closed column's band, or a slow pass
  across it, now lands in that column, where 26.12.13 landed the side's new-column lane. Where the band covers the
  line's whole box, the line keeps its box and the column wins the tie, as before.
