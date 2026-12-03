- **Changed (breaking, behavior):** `decideSplit` and `layoutSplit`: a fixed length that is not kept is now held
  between the two needs, `min(max(length, own need), room − need of its sibling)`. Before, a fixed length under its
  side's need was taken as it is, so a split node pinned shorter than its panes' need was drawn at the pin with its
  panes squeezed at any size; it now lands at that need. Where the two needs don't fit, both sides are squeezed in
  proportion to their needs, whatever the length (before, a fixed side's need in the squeeze was capped at its length).
  A kept length is still exact, and a length across a split is unchanged. A host that wants a length under a pane's
  floor honoured reports the pane's floor as at most that length. `splitNeed` keeps only the kept and across
  exceptions. See docs/decisions/0019-a-fixed-length-is-honoured-between-the-needs.md.
