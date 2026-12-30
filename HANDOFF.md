# CHRONO-10 — HANDOFF

## Project
- **Name:** CHRONO-10 (Slapjam #4 — Theme: "10 Seconds")
- **Path:** `C:\Projects\slapjam-4`
- **Stack:** Vite + TypeScript + HTML5 Canvas + Web Audio API
- **Target:** 720x1280 mobile portrait (responsive fit), itch.io ZIP with `index.html` at root
- **Repo:** https://github.com/haneef27/chrono-10-slapjam4 (public, `main`)

## Done
- [x] Upgraded reusable engine modules:
  - `Viewport.ts`: responsive aspect-preserving scaling, correct DPR logical coordinate mapping, touch-scroll prevention.
  - `Input.ts`: one-thumb/mouse drag tracking + double-tap detection + tap/swipe compatibility.
  - `Juice.ts`: fixed per-particle physics, burst helper, popups/combo utilities.
  - `SoundEngine.ts`: procedural clockwork melody/beat (accelerates in final 3..2..1), crystalline shard chimes, shift bass drops, freeze/graze SFX, clean mute toggle.
- [x] Built full CHRONO-10 gameplay in `src/engine/GameShell.ts`:
  - Prominent 10.0s radial clockwork countdown ring + 3..2..1 shift telegraph icon preview.
  - 0.15s hit-stop flash at 0.0s and one of 5 Reality Shifts (Gravity Flip, Mirror Controls, Hyper-Speed Rush 2x + bonus shard stream, Twin-Core Split, Solar Eclipse spotlight cone), with palette shift and permanent Chrono Multiplier x1->x2->x3->x5.
  - Rotating laser gate visuals with exact collision-matched sliding gaps, dual symmetric gaps in Twin mode; Chrono Shards charging a 3-shard Time-Freeze Pulse (double-tap or HUD button) that freezes hazards and shatters nearby gates for bonus points.
  - Near-miss GRAZE bonus for close passes; end-run recap panel (shifts, best multiplier, shards, grazes, pulses/best shatter).
  - Layered parallax clockwork gears on obsidian `#07090F`, champagne gold `#D4AF37` / electric cyan `#38BDF8`, Manrope typography, volumetric core trails, particle bursts, directional screen shake.
  - Title + Game Over overlays, localStorage high score, instant restart, mute + reduced-FX toggles (FX persisted).
- [x] Polish/balance/music pass: graze bonus, run recap, 3..2..1 countdown pulse, reduced-FX toggle, fairer early pacing/gap tuning, procedural melody layer.
- [x] Updated `index.html` (Manrope, mobile viewport, favicon data URI, mute/FX buttons) and `src/main.ts` wiring.
- [x] Added `npm run build` / `dev` / `preview` scripts to `package.json`; updated `.gitignore`.
- [x] Production build succeeds; `scripts/package_itch.ps1` produces a single self-contained `slapjam-submission.zip` (inlined JS, `index.html` at exact root) that runs inside strict itch.io iframes and local previews.
- [x] Headless Chromium verification at 720x1280 and 390x844: 28/28 assertions passed, zero console errors.
- [x] All changes committed and pushed to GitHub (latest: `0e323fb`).

## In Progress
- [ ] itch.io submission.

## Next Step
1. Upload `slapjam-submission.zip` to itch.io as an HTML5 browser game (embed 720x1280, tick "This file will be played in the browser").
2. Open the itch page in a private/incognito window to confirm it runs.
3. Add cover image + 3-5 screenshots/GIF and the description/controls/theme text.
4. Submit through the Slapjam #4 jam page before Dec 31, 2026 15:00 UTC. Tick only tools actually used.

## Notes
- `index.html` sits at the zip root and `vite.config.ts` keeps `base: './'` for iframe compatibility.
- Audio is procedural Web Audio (melody + SFX), unlocks on first tap; mute/FX toggles included.
- Rebuild/package: `npm run build` then `powershell -ExecutionPolicy Bypass -File scripts/package_itch.ps1`.
