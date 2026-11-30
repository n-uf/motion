- Root: `distance(r, p)`, how far a point lies from a rect (0 inside or on its edge, else the straight line to its
  nearest point), and `nearestWithin(rects, p, reach)`, the key of the rect nearest a point within `reach` px of its
  nearest edge, or null. A rect holding the point wins; equal distances (within `EPS`) go to the first in the map's
  order; a `reach` under 0 or NaN is a plain hit test; a point with a non-finite coordinate picks nothing. For hit
  bands around thin controls, such as a touch target around a rail.
