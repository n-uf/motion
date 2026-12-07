- **Fixed: a fast drag released on a closed column's band opened a new column** (26.12.15). Where a side shows no
  column but holds one that draws nothing (its panels closed, or folded into its rail with none drawn), the side's
  new-column lane (`column:<side>:$`) was hit over that column's band as well. After a fast approach, a release on the
  band's outer part opened a new column, while a slow one joined the column. The side's one line is now hit over its
  drawn box less the rail and less that band, so a release on the band never opens a new column, at any pace. A fast
  release there joins the column again. Within 8 px of the band's outer side, where that side is not the window's
  edge, a fast release can still float (the landing model's depth margin); a slow one joins. The column's lane, its
  marks and the line's drawn box are unchanged. In the strip between the band and the window's edge (an inset), the
  line is now the only lane hit, so a slow release there opens a new column, as a fast one already did. Where the band covers the line's whole box, the line keeps its box and
  the column wins the tie, as before.
