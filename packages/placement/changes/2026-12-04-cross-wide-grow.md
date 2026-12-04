- **Fixed:** growing back brings an item out of the » into a form too wide across. Giving way keeps an item's last
  drawn form when it is wider than the stack's cross size (its `cross.min` over it) and its next form is the », but
  growing back refused that form, so the item stayed in the » with room to spare. Growing back now refuses only a form
  the way down would step out of across, so it is the exact reverse of giving way here too.
