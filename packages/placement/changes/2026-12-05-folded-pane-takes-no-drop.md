- **Changed (breaking in behavior, not in types):** under a fold, on the base basis, a pane you see folded takes no
  drop. The hold does not change to a place (beside, swap or join) of a pane that is a strip both at the lift and in the
  frame drawn for the hold, unless the hold is already a place of that pane; there the hold stays as it is, and so does
  its frame. The read names no strip off the strip (`read.folded` stays null). Before, the base's map offered such a
  pane's places while the screen showed it folded: a pointer on its way to the strip took a place of the pane a few px
  before reaching it, and that place's preview moved the strip away. The place below such a pane is no longer reached
  from home: a release in the gap above its strip puts the held pane back, where it used to commit that drop. It is
  still reached with nothing held (the base is drawn), from a preview that draws the pane open, and once the host has
  opened the pane. Nothing changes for panes open at the lift, on the lift basis, or without `fold`.
- **Changed:** the hit conformance's `hold-measures` does not count a kept place as past both measures where the map's
  place names a pane drawn as a strip at the lift and in the frame drawn for the kept place.
