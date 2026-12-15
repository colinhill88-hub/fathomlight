# Repeatable checks

[Start](Start.md) · [Board](Board.md)

Use Node 22 and the repository checks in AGENTS.md. Test the production build with vite preview in disposable profiles. Never use Colin’s live storage or publish a save code. Record build, device, browser, viewport, quality, save conditions and whether a route was seeded.

| Route | Evidence |
|---|---|
| Shallows | Same spawn, zoom and gear. Hover 2 seconds, swim right 4, coast 2, reverse 3, dive 3, boost 2, release 3. Repeat near the surface and with upgrades. Compare travel, input delay and pose at normal speed. |
| Actions | Scan a sea fan, collect, cancel a reach, weld, enter and leave home. Watch shoulder angles and fin continuity. |
| Base | Empty home and developed production base. Inspect powered and disconnected segments, working belts, pumps and a busy Sanctuary. |
| Continuity | Transfer PC to phone, change inventory and a named resident, transfer back and reload. Check progress and recovery with a disposable older copy. |
| Europa | Use a separate unlocked fixture for surface, scan, ice, ride and return. No campaign unlock changes. |

For visual work keep one short matched clip or frame strip. For technical work keep a compact result and failure case. Run the relevant route only. At P06 and before release repeat the demanding routes after 20 minutes on real hardware.

Compare PC default with ?mobile=0 and ?mobile=1 on the same viewport when diagnosing rendering. These switches select the experiment, not device hardware. Check actual iPhone Safari separately. Record median and p95 frame intervals, visible stalls and touch behavior. 30 fps allows about 33.3 ms per frame. Check that lower frame rates do not alter movement, oxygen or production rates. A desktop emulation result leaves phone sign-off open.
