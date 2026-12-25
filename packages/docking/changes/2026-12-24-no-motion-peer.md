- **Changed: `@n-uf/motion` is no longer a peer dependency.** It was an optional one, `^26.12.x`, a range that no 27.x
  version meets. Nothing in the built package imports motion now, type definitions included, so `@n-uf/docking` type-checks
  on its own.
- **Removed: `AssertLanding` and `AssertGeometry`** from `@n-uf/docking/testing`. The library's own tests hold the fit of
  its lanes and drags to `@n-uf/motion/drag`. A host with both packages can pin it in its own suite:
  `type Fits<A extends B, B> = A; type LanesFit = Fits<DockRegions, LandingRegions>`.
- **Added: the types that signatures named and no entry exported.** `ColumnSide`, `PlaceLike` and `ZoneDecl` from
  `@n-uf/docking`, `HostDrag` from `@n-uf/docking/testing`.
