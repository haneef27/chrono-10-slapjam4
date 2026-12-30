# CHRONO-10 — Slapjam #4

Every 10 seconds, reality shifts. Pilot a luminous Chrono-Core up an infinite cyber-clockwork spire with one-thumb drag (or mouse drag), weave past rotating laser gates, and collect Chrono Shards.

- **10.0s radial clockwork countdown** with a 3..2..1 telegraph previewing the next shift.
- **5 Reality Shifts:** Gravity Flip, Mirror Controls, Hyper-Speed Rush (2× velocity + bonus shard stream), Twin-Core Split, Solar Eclipse (spotlight cone).
- **Permanent Chrono Multiplier** x1 → x2 → x3 → x5 for each 10s survived.
- **Time-Freeze Pulse:** collect 3 Chrono Shards, then double-tap or hit the HUD button to freeze hazards and shatter nearby laser gates for bonus points.
- **Procedural Web Audio:** accelerating clockwork ticks, crystalline shard chimes, shift bass drops, clean mute toggle.

## Build & Package
```bash
npm install
npm run build
powershell -ExecutionPolicy Bypass -File scripts/package_itch.ps1
```
Upload `slapjam-submission.zip` to itch.io (`index.html` is at the zip root).

See `HANDOFF.md` for current status.
