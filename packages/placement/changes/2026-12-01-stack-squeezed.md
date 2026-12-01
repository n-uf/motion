- `fitStack`: a stack that doesn't fit (the `overflow` note) is now drawn inside its length, so a drawn size can be
  under its form's `main.min`: the item is *squeezed*. The length the stack lacks (the note's `over`) comes off in one
  order:
  1. the fixed items whose form grows (such as a title), in proportion to their `main.min`;
  2. the other fixed items, one at a time, in the give-way order: the lowest `rank` of the form each is in first, then
     unkept before `kept`, then the item used longest ago, then the later in the stack;
  3. the items that take steps (movable ones, and fixed ones with `stepping`), the growing ones first, then the others
     one at a time in the same order (of two alike in rank and `kept`, the one used longer ago is at 0 before the
     other yields).

  The gaps and padding keep their sizes, and the » entry stays whole at the end, before the end padding. Before, every
  drawn item kept its `main.min`, and the last items and the » entry ran past the end of the stack. Forms, notes, `need`
  and every fit without `overflow` are unchanged. **A host must now clip or ellipsize each item to its rect**, since a
  squeezed rect is shorter than the item's content.
- `fitStack`: a stack shorter than its padding, gaps and » entry together (its items then all at 0) gives up the gaps
  first, then the padding. The entry is cut to the length only when the length is under the entry's own size.
- `resizeBetween` and `resetBetween` leave a squeezed stack as it is: they return the same object and write no length.
