- **Changed: docking reads a form by its flags, never by its kind.** `StackForm.rail`, `StackForm.panel` and a `wrap` spec decide,
  as `formRail`, `formPanel` and `formWraps` read them, so a form with a name of the host's own docks, folds and goes into a
  rail as one of the known kinds does. Forms of the known kinds are laid out as before, with one exception: a form of the
  kind `wrap` with no `wrap` spec doesn't wrap, so a rail or an upright float no longer passes it over.
- **Fixed: `DockItemLayout.formKind` is the form's own kind in a rail too.** It said `"rail"` for any tile there. It still does
  for a member with no tile, which is drawn as docking's own square.
