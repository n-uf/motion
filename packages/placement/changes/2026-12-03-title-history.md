- **Added:** `StackStep.held`, set on a stack with a growing fixed item (a title): whether it still held its natural
  length when the step was taken. A history without it (from an older version) is read by each step's kind: a step to
  a form of the same kind was taken while the title held.
- **Fixed:** growing back beside a title is the exact reverse of giving way. A step taken after the title shrank came
  back only with the title at its natural length, so growth could stall, and a step into the » that opened only after
  the title shrank could leave items in the » with room to spare. Each step now comes back under the hold it was taken
  with, and a fit whose history has a step taken after the title's shrink starts with the title shrunk, as a fresh fit
  has it.
- **Fixed:** a batch into the » of a lower level than a title's now comes before the title shrinks, like every other
  step of a lower level.
