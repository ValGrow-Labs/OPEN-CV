# Milestone 1C positioning test page (`/m1c.html`)

The approved MilliMesh scanner interface, limited to Milestone 1C, and driven by this repository's camera and coin
detector instead of the prototype's simulation. Its purpose is physical iPhone verification of three things only:
coin recognition, reference tracking, and puzzle-fit alignment. It does no hand scan, takes no measurement, and stores
or sends no images.

The test procedure, sample counts and report template live in the MilliMesh handoff repository (`m1c/PROTOCOL.md`,
`m1c/run-log.csv`, `m1c/REPORT-TEMPLATE.md`). That protocol is a draft until the owner approves it.

## Open it

- Deployed: `https://<domain>/m1c.html`. The camera needs HTTPS (or `localhost`).
- With the tester panel: `https://<domain>/m1c.html?diag`. The panel starts collapsed, so the screen looks as it will
  to a customer; tap **Diagnostics** to open it.
- Locally: `cd frontend && npm run dev`, then `http://localhost:5173/m1c.html`. The page reads `/api/config`, so run
  the backend too (or `docker run --rm -p 8000:8000 glovesize` and open `http://localhost:8000/m1c.html`).

The page is built with the rest of the frontend (`vite.config.ts` lists it as a second entry), so any deployment of
this branch serves it. The handoff states that no deployment is authorized without the owner's approval: keep any
deployment private (basic auth at the proxy) and `noindex` (already set in `m1c.html`).

## The flow

Welcome → choose a coin (the server's coin list decides which are available) → set up the fixture → start camera →
place the coin → line up the gold sheet with the target → "Aligned. Hold still." The screen stays there while the
alignment holds: there is no hand capture, no timer-driven completion, and no fake success.

## What drives the screen

The interface's only input is `EngineInputs` (`src/approved/lib/scanner/simulation.ts`). On this page they come from
`src/approved/lib/live/engineInputs.ts`, which turns each coin-detector result into them:

| Input | Source | Measured? |
| --- | --- | --- |
| `coinDetected` | a coin the detector accepted recently (dropped after `lostAfter` results without support) | yes |
| `offsetX`, `offsetY` | coin centre against the target centre, mapped through the cover-fitted video | yes |
| `distance` | the coin's expected on-screen diameter at the target size, divided by its observed diameter | yes |
| `poseKnown` | a supported coin on this frame **and** the ellipse looks flat enough (hysteresis: level below `calibration.warn_tilt_deg`, not level above `calibration.max_tilt_deg`) | yes |
| `coinObscured` | the detector's `coin_occluded` reason on the same coin, `issueAfter` results in a row | yes |
| `lightingOk` | `coin_glare`, or frame brightness outside `capture.brightness_range`, `issueAfter` results in a row | yes |
| `motionSteady` | `coin_blurry` `issueAfter` results in a row, or the coin moving faster than `maxSpeedDiamPerSec` | yes |
| `tiltX`, `tiltY`, `roll` | always 0 | **no**: a circle has no tilt direction and no rotation |
| `coinDisplaced` | always false | **no**: needs the fixture's own markers |

Unknown values stay unknown. A tilted coin makes the pose unknown, so the screen withdraws green and asks to reposition
the phone; it never shows a direction or angle it did not measure. Green (aligned) is entered only when the pose is
known and every correction is inside the approved tolerances, and it is withdrawn on the first frame without support.

Rejection reasons count only for the coin already being tracked (within one diameter of it, similar size). A
background shape the detector half-recognises does not raise "Find softer light" or "Uncover the coin" before a coin
was ever found.

The detector reads the camera frame straight from the video element, sharp and unmodified. Motion blur is drawn
only on the on-screen preview.

### Assumed values (to set from physical testing)

In `liveParams()` in `engineInputs.ts`, marked `ASSUMED`:

- `lostAfter: 4` results without support before the reference is dropped.
- `issueAfter: 2` rejected results in a row before an issue is shown.
- `validAfter: 3` supported results in a row count as a valid reference (diagnostics only).
- `maxSpeedDiamPerSec: 1.5` coin diameters per second.

Everything else comes from `config/measurement.json` (`coin_detection`, `live_scan`, `calibration`, `capture`).

## Diagnostics (`?diag`)

The panel shows the live phase, the detector's result for the latest frame (accepted, rejected or none, confidence,
reasons, time), the tilt, level and speed, the offsets and distance, and the startup milestones. Its buttons:

- **Mark**: adds a numbered marker to the run, for noting an event (coin covered, lights changed) against the timeline.
- **Run report**: downloads `m1c-run-<time>.json` for the current run: build commit, coin, device and video details,
  milestones, summary statistics, every phase change and marker, and one record per detector result (timing,
  accepted, confidence, reasons, ellipse, brightness). Numbers only, never pixels.
- **Startups (n)**: downloads the startup log kept on this device (last 200 runs), for the cold-start timings.
- **Clear**: empties that startup log (asks first).

Milestones (ms since the camera was requested): `camera_ready`, `tools_ready`, `first_candidate`,
`first_supported_rim`, `valid_reference`, `first_aligned`.

The build commit comes from Coolify's `SOURCE_COMMIT` build argument (see the `Dockerfile`), or `git rev-parse HEAD` in
a local build.

## Tests

- Unit: `cd frontend && npx vitest run src/approved` (the mapping from detector results to `EngineInputs`, including
  that no signed tilt, roll or displacement is ever reported).
- End to end, with a synthetic coin as the camera: `npx playwright test e2e/m1c.spec.ts --project synthetic-coin`
  (needs `GLOVESIZE_PYTHON` pointing at the backend's Python). It checks aligned, slide left, move farther, tilted
  (reposition, no green) and an empty view, that the page makes only GET requests, and that the console stays clean.

These are synthetic checks. They do not replace the physical iPhone runs in the protocol.

## Where the code is

- `frontend/m1c.html`, `frontend/src/approved/`: the page. The interface files under `components/scanner/` and
  `lib/scanner/` are copied from the approved prototype; changes are limited to the live camera view, the fixture
  wording, and the engine mode in `simulation.ts`.
- `src/approved/lib/live/`: the live engine (`referenceEngine.ts`), the mapping (`engineInputs.ts`) and the
  diagnostics (`diagnostics.ts`, `startupLog.ts`).
- Fonts are self-hosted (`@fontsource-variable/sora`, `@fontsource-variable/manrope`); nothing loads from another
  site. Tailwind is scoped to `src/approved/` and does not touch the main app's styles.
