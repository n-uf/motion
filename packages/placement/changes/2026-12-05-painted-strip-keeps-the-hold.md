- **Changed (breaking in behavior, not in types):** under a fold, the hit on the base basis reads a strip from the
  frame on screen, and the strip moves nothing. That frame follows the hold: the base with nothing held, the lift at
  home, `after(held)` for a held place. Over a rail of it, `hold(state, point)` gives `state` back and `read.folded`
  names the pane painted there, so home stays home (a release puts the pane back), a held place stays held (a release
  commits it as previewed) and nothing stays nothing. Before, only the base's rails took no drop: a strip painted at
  home or in a preview, over a pane the base opens (releasing the held pane can open a pane folded beside it, or move
  a rail), offered a drop there. The lift basis is unchanged: over its rails nothing is held. Off the strips of the
  frame on screen, the hold is the basis's zone map as before: on the base basis the open panes are tested against the
  base while another frame may be painted. Without `fold`, nothing changes.
- **Changed:** `TilingDragOptions.railOffset` is asked at every read with the folds of the frame drawn for the hold
  (before: the lift's alone, and on the base basis never), with the fold heading the rail and its index in that
  frame's `folds`. A host whose frames differ keys each rail by its fold's `id` (a fold with no `id` has no key that
  stays the same across frames), and passes the hold whose frame is painted. `hit.foldedAt(point)` keeps its shape: it answers with nothing held (the base on the base basis, now at the
  host's offsets), and is pure; during a drag the strip under the pointer is `read(...).folded`.
- **Changed:** the hit conformance's `spine-no-place` is checked per hold and the frame drawn for it: over that frame's
  rails the read names the painted pane, the frame stays, a second step changes nothing, a release gives what the
  frame shows, and with nothing held there is no place. A host adapter that passed it before may now report a strip
  painted at home or in a preview that offered a place.
