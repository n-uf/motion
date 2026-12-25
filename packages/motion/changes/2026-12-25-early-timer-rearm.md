- **Fixed:** a hold or a dwell no longer gets stuck when the host runs its timeout a fraction of a millisecond early. A
  `createBrowserClock` timer now waits until `now()` has reached its time before it calls back (and `clearTimer` cancels
  it during that wait too), and `createMachine` arms its deadline again when any clock wakes it early. A deadline that has
  passed and whose event the reducer ignores is still not armed again. This covers `createTouchPress`,
  `createDwellMachine` and `createPagedSwipe`.
- **Fixed:** a tick at exactly the deadline always counts. The touch press, dwell and paged swipe reducers compared the
  time held (`t - since`), which floating point can round to just under the wait; they now compare `t` with the same sum
  as their deadline (`since + hold`, `since + dwell`, `last + idle`).
- **Fixed:** `clearTimer` of `createBrowserClock` also cancels on a host whose `setTimeout` returns `undefined`.
- **Docs:** `TouchPressConfig.lift` and `createTouchPress` say that the default `lift: 6` is for drags, and that a
  stationary long press (one that opens a popover) should pass `lift: Number.POSITIVE_INFINITY`.
