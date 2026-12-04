- **Changed (types only):** `RawPointerEvent.pointerType` is `PointerKind | (string & {})`, so editors suggest the
  known kinds (`mouse`, `pen`, `touch`) while any other string is still accepted. Unknown types are still treated as
  mouse. No runtime change.
