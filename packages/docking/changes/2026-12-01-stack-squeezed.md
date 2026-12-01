- Drop targets: a drop is refused when it makes an edge overflow by more than it did with the item lifted (an edge that
  fits counts as 0). Before, a drop onto an edge that already overflowed was accepted as long as it added no new note,
  even when it made that edge overflow further.
- Drop targets: a fixed item's floor is its `main.min`, or a title's natural width, as before. It is now read as the
  shorter of that and the item's length with the dragged item lifted. Before, a window whose title already sat under its
  natural width (a crowded or overflowing title bar) refused every drop anywhere in it; now only drops that shorten the
  title further are refused. An edge that overflows is drawn squeezed, with its fixed items under their `main.min` (see
  `@n-uf/placement`'s `fitStack`).
- A squeezed item is held at the length it lands at elsewhere when lifted (its form's `main.min`; a movable grower on a
  bar its natural length), with the grab point clamped into it, not at the shorter length it was drawn at. Its home
  landing stays where it is drawn.
- The end zone's insertion line is read from the » entry's rect, so it lies where the entry is drawn.
