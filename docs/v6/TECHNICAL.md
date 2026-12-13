# ArchiCut AI 6.0 – technical notes

For the decision log and phase history see `PROGRESS.md`. For the look and tokens see `design-system.md`.
User guide (Hebrew): `docs/guide-he.md`.

## Architecture

| Area | Files | What it does |
|---|---|---|
| Engine | `src/render6/engine.ts` | `VizEngine`: renderer, two passes (far layer with its own camera and depth range, then the scene), GTAO, depth of field, bloom, output (ACES), colour grade (only when not neutral), SMAA / FXAA. Sun, sky light, IBL from a cube capture of the far layer, window area lights, lamps. Stills, tiled stills, progressive still, 360° capture. |
| Quality | `src/render6/quality.ts` | Four modes + automatic (GPU name and frame rate; never picks "pro"). Per device in `localStorage` (`archicut-6-quality`, `archicut-6-quality-auto`). |
| Sun and sky | `sun.ts`, `sky.ts` | Solar position from day of year, solar hour and latitude (no daylight saving, no equation of time). Procedural Z-up sky with clouds. |
| Landscapes | `landscape.ts`, `noise.ts` | 18 procedural far scenes (no image assets). |
| Plants, water, wind | `vegetation.ts`, `water.ts`, `wind.ts` | Leaf clusters, shared water material, wind time uniform. |
| Materials | `pbr.ts` | PBR roles and relief maps on top of the 4.0 procedural textures. |
| Building scene | `buildingScene.ts`, `models/*` | Builds the 3D scene from `buildModel` solids. Detailed furniture models fill exactly the item box; plans, sections and elevations keep the item parts. |
| Ground holes | `groundHoles.ts` | Exact basin holes in site ground for sunken pools. |
| UI | `src/ui/view3d/viz.tsx`, `Studio.tsx`, `studioSheet.ts` | Time bar, environment panel, studio, studio image to sheet. |
| Styles, furnishing | `src/building/styles6.ts`, `furnish6.ts`, `src/ui/building/Design6.tsx` | 14 styles, preview, alternatives, rule-based furnishing, layout check. |
| Templates | `src/document/templates6.ts`, `src/ui/Templates6.tsx` | 14 templates, previews rendered in the browser. |
| Draft detection | `src/building/detect6.ts`, `src/ui/building/Detect6.tsx` | Otsu threshold, horizontal / vertical runs, merge, gaps (door / window / junction), joins, rooms by flood fill. |
| Sheets | `src/drawing/tiles6.ts`, `exporters.ts` (`buildTiledPdf`) | A4 tiling with overlap strips, cut lines, registration crosses, 50 mm check bar; images only on the pages they reach. |
| Theme | `src/ui/theme6.ts`, `index.css` | Light / dark, `data-theme` on `<html>`. |
| Lab (dev only) | `lab.html`, `src/render6/lab.ts` | `/lab.html?mode=v5|rt|pt&cam=N` under `vite dev`; not in the build. |

The engine never changes the model: no size, shape or position is changed for the look. Detailed models are scaled
into the item's own box.

## Data model (all optional, no schema bump)

- `BuildingData.viz` (landscape, viewDir, hour, day, lat, clouds, exposure, contrast, saturation, warmth, vignette,
  lampsDay), `cameras` (`SavedCamera`), `alternatives` (`DesignAlt`), `underlay` (reserved).
- `SiteData.viz`, `SiteData.cameras`.
- `Opening.glassType`, `screen`, `screenClosed`, `divV`, `divH`, `frameW`, `leaves`, `fold` (a boolean, not a new
  variant, because 5.0 drops unknown variants).
- `Furniture.auto` (run id of automatic furnishing). New kinds: garden items, `basin-inset`, `vanity-cabinet`.
- `WallZone` bands use the existing `z0` / `z1` fields.
- Sheet `view3d` items: `rich` (realistic look), `imageKey: 'studio'` (a kept studio picture).
- `migrate.ts` checks every 6.0 field on load. The file version is unchanged.

## Compatibility and rollback

- 6.0 seeds one demo once (meta `seeded-v6-demos`). Opening a 5.0 project, in the plan or in 3D, writes nothing.
- Verified in one browser profile: 5.0 → 6.0 → 5.0 → 6.0, 70 / 70 checks
  (`/mnt/project-files/archicut-ai/verification-6.0/upgrade_rollback.cjs` and `-result.txt`). The 5.0 user project
  was made by the 5.0 browser test in the real 5.0 interface.
- Rollback after a merge: revert the merge commit on `main` (the "Publish site" workflow republishes 5.0). The 5.0
  restore point stays on `backup/v5.0.0` and `backup/v5.0.0-site`. Project data needs no migration either way.
- Site backups are code backups. Projects live in each browser's IndexedDB; users back them up with
  "גיבוי כל הפרויקטים".

## Tests

- Unit: `npx vitest run` – 270 tests in 28 files (76 new in 6.0).
- Browser: `npx vite preview --port 4173 --strictPort` then `bash e2e/run-all.sh` – 24 scripts, 514 checks, all pass,
  ruler 99.991 mm. New: `t_v6_site` 16, `t_v6_urban` 15, `t_v6_design` 39, `t_v6_import` 22, `t_v6_sheets` 9,
  `t_v6_theme` 16.
- 3D in tests runs on SwiftShader (software WebGL): `--use-gl=angle --use-angle=swiftshader
  --enable-unsafe-swiftshader`. No real GPU, Safari, iPhone, iPad or touch device was available.
- Lint: `npx oxlint src` – 0 errors. Types: `npx tsc -b`.

## Metrics (same machine, headless Chromium, SwiftShader software WebGL)

Software WebGL is far slower than any graphics card; the numbers compare builds, they are not real-device speeds.
Project: "בית פרטי דו־קומתי" (a 3.0 demo present in both versions). Script: `verification-6.0/metrics.cjs` in the project files.

| | 5.0 | 6.0 performance | 6.0 balanced | 6.0 high |
|---|---|---|---|---|
| Home screen ready after reload (median of 3) | 218 ms | ~270 ms | ~270 ms | ~270 ms |
| JS heap on the home screen | 24 MB | 27–32 MB | 27–32 MB | 27–32 MB |
| Open the 3D tab to the first frame | 0.54 s | 2.6 s | 4.3 s | 10.0 s |
| Frames per second while orbiting (software) | 38.7 | 13.7 | 6.7 | 4.7 |
| JS heap with the 3D view open | 22 MB | 25 MB | 53 MB | 53 MB |
| Main script (gzip) | 541 KB | 811 KB | | |
| Offline single file | 5.7 MB | 6.4 MB | | |

The landscape costs little (performance without landscape: 10.7 fps vs 11.3 before the MSAA change). Turning off
multisampling in performance mode and skipping a neutral colour grade raised it from 11.3 to 13.7 fps.

## Known limits

- No physically based path tracer: `three-gpu-pathtracer` 0.0.28 fails on three r187, newer versions need WebGPU.
  The studio uses a progressive accumulated still instead.
- Studio video is recorded in real time from the canvas (`MediaRecorder`, WebM in most browsers); on a slow device it
  can stutter, and its length follows real time.
- Draft detection: horizontal and vertical straight walls only; door swings are not read; windows are missed when
  walls are drawn as two lines; text and dark furniture can create short pieces (short loose pieces are dropped).
- Faint shading lines remain on vaults.
- Sun position: solar time, no daylight saving; an illustration, not a shading study.
- Templates and demos hold sample values; urban tools are concept planning only.
- Not tested on a real GPU, Safari, iPhone, iPad or a real touch screen.
