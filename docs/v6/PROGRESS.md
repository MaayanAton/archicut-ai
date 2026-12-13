# ArchiCut AI 6.0 – "Visual Revolution": decisions and progress log

Branch `claude/project-thread-ps7vx6` (from main `caac89b` = 5.0 = `backup/v5.0.0`). Not merged, not published.
Read this file first when resuming work.

## Reference video

The attached video (13 s, 392×850, a phone recording of an Instagram story filming a laptop screen) was analysed from
still frames extracted with ffmpeg (2 fps). The video itself was not watched and its sound was not heard.
Sequence: paper floor plan with Hebrew room labels → white 3D extrusion → furnished dollhouse view without a roof,
floating room labels with name and m² → style cards (industrial loft, modern Mediterranean, Japanese…) → eye-level
photoreal interiors (sea at sunset through a glass wall, warm light, wood floor, arched niches, rattan, plants).
Bottom bar: numbered style chips, WASD walk, T top view. Used only as a quality target; nothing copied.

## Engine decision (phase 0)

Prototype: `lab.html` + `src/render6/lab.ts` (served by `vite dev` only; not part of the build). The flagship
demo is rendered from its saved cameras three ways, with real screenshots (Playwright + swiftshader WebGL):

| Mode | What | Result |
|---|---|---|
| `v5` | the 5.0 pipeline | flat colours, no sky, plain ground |
| `rt` | the new real-time engine | sky, landscape, image-based light, soft shadows, AO, PBR, detailed models |
| `pt` | progressive still (many frames averaged, jittered camera and sun) | smooth edges, soft shadows |

Decisions:
- **Keep three.js + WebGL2** (no rewrite; Babylon would mean rewriting 5 versions of 3D code). WebGPU is not
  available everywhere yet.
- **Two-pass rendering**: a far layer (procedural Z-up sky, procedural landscape, own camera with its own depth range)
  and the main scene, then post effects: GTAO (high/pro), DOF (photos), bloom on very bright parts only, ACES/AgX
  tone mapping, colour grade, SMAA/FXAA.
- **Image-based light** from a cube capture of the far layer (sky + landscape), white-balanced (less blue indoors).
- **Window lights**: RectAreaLights on the glazed openings nearest to the camera.
- **Thin glass** (Fresnel reflections, no refraction) instead of transmission (the far layer is not in the
  transmission buffer). Six glass types.
- **Path tracing was tried and dropped for now**: `three-gpu-pathtracer` 0.0.28 (the last WebGL version) fails on
  three r187 (missing shader chunk `cube_uv_reflection_fragment`); 0.0.29+ needs WebGPU. Replaced by the
  progressive still. A WebGPU path tracer is a possible future step.
- **Landscapes are procedural** (code-drawn, offline, original; no image licences). Water views open up: the flat
  ground ends just beyond the project in the view direction and the land falls towards the sea, so the water shows
  from eye level.
- **Detailed furniture models in 3D only**: each fills exactly the item's box (position, rotation, height). Plans,
  sections and elevations keep using the item's parts. Items whose worktop is cut by a sink keep the solid.
- **Realistic look switch** (`setBuildingLook`): smooth shading across curved facets (domes, vaults, arches,
  columns) with creased normals at 35°, plaster relief on plain surfaces, PBR roles, thin glass. Off = the 5.0 look,
  byte-for-byte the same materials.
- **All new data fields are optional** (no schema bump). 5.0 keeps unknown fields, so a project saved by 6.0 and
  opened in 5.0 keeps them. A folding glass wall is a field (`fold`), not a new variant, because 5.0 drops unknown
  variants.

## Done

- Engine core `src/render6/`: quality modes (performance / balanced / high / pro + automatic), sun by date, hour and
  latitude with season-aware sunrise and sunset presets, sky, 18 landscapes, PBR materials with relief maps,
  thin glass, insect screen material, detailed models (living, bedroom, kitchen, bath, garden), ground holes for
  sunken pools, light fittings as real lights at dusk, progressive still, tiled stills up to 4K.
- Openings: glass type, insect screens (fixed, sliding, pleated, roller, with how far closed), several leaves
  (sliding on alternating tracks, folding), glazing divisions, frame width; 13 new presets.
- Garden items (category "גינה, בריכה ומרפסת"): pools (rect, lap, round) with a basin below the floor, raised spa,
  sun lounger, garden sofa/armchair/table, parasol, planter, olive, palm and citrus trees, hedge, garden lamp.
- Flagship demo `src/building/demo6.ts` "הדגמה 6.0: בית יוקרתי מול הים" with view settings and six saved cameras.
- Loading checks for every 6.0 field (`migrate.ts`). Unit tests `src/building/v6.test.ts`.

### Phase 1–2 (in the app)

- `Building3D` draws with `VizEngine`. Picking, dragging, wall-surface marks, horizontal cut, levels and the 5.0
  walk are kept. The 5.0 sun sliders are replaced by the time of day; "מצב לילה (תאורה)" moves to 2.5 h after sunset.
- Quality select (same name, "איכות תלת־ממד"): automatic (frame-rate driven, never "pro"), performance (= the 5.0
  look of materials), balanced, high, professional. Kept per device in localStorage.
- Shared controls in `src/ui/view3d/viz.tsx`: time-of-day bar over the view (slider, season-aware presets,
  landscape), environment panel (date, latitude, clouds, exposure, contrast, saturation, warmth, vignette, lamps by
  day, a note that this is not a shading study). Saved in the project (`viz`) 0.7 s after the last change, without an
  undo step.
- Saved cameras (`cameras`): save, rename, delete, smooth move; eye-level cameras open the walkthrough.
- Dollhouse view: roof and ceilings off, steep view, room names and net areas floating over the rooms.
- Walkthrough: time-based speed (slow / normal / fast), eye height 0.90–2.00 m, walls stop the walker (slides along
  them) and doorways / floor-level glass doors let it through, fly mode (R/F), Esc leaves, T = top view. Ceilings and
  roofs are shown automatically at eye level.
- Render studio (`src/ui/view3d/Studio.tsx`): frame of the output aspect drawn over the view, Full HD / 2K / 4K,
  PNG / JPEG, fast or progressive (24 / 64 samples, cancel), exposure / contrast / warmth, depth of field, 360°
  equirectangular panorama (six cube views joined on the CPU), camera-path video through the saved cameras
  (MediaRecorder, real time, optional hour transition). The engine has a `busy` flag so the view does not draw
  between the frames of a still.
- Openings panel: "זכוכית, כנפות ורשת (6.0)": glass type, profile width, leaves, glazing bars, folding glass wall,
  insect screen with how far closed and an open/close demonstration. Plan symbols draw the leaves, the folding
  zigzag and the screen; the profile width is the same in plan and 3D.
- Curtains sway gently (vertex shader, more at the hem; size and position unchanged) from balanced quality up.
- Sheets keep the 5.0 look for 3D pictures (the look is switched back after the snapshot).
- Fixed: the far terrain was wound clockwise and culled when seen from above (only water showed beyond the near
  ground); sand only along the shore; the sea reflects a higher (bluer) part of the sky at grazing angles.

## Phase 3 (site, plants, water) — commits 0ef1825, 1ac39d4, c1357b0

- Site 3D view on VizEngine: quality modes, time bar, landscape (park by default), environment panel, cameras,
  studio with camera-path video, walkthrough (walk / run / bike, eye height follows the terrain), night lamps,
  Esc / T / F keys. `viz` and `cameras` are saved in site projects (same sanitizers as buildings).
- **Fix:** lamps were set in physical candela against a sun of 3.2, so every night view burned out. They now use
  the renderer's light scale (`LAMP_I` in engine.ts).
- Leafy plants (`render6/vegetation.ts`): clump crowns, conifer tiers, trunks with limbs, built inside the same
  envelope as the plain shapes (unit tests check it). Plan and sections unchanged; performance mode keeps the 5.0
  shapes. Foliage sways when the quality has wind.
- Scatter plants (`site/scatter.ts`, `ui/site/ScatterPanel.tsx`): mixes or one plant, spacing, margin, size variation,
  keep-off rules, green preview circles on the plan, one undo step, real editable elements. Poisson disk, seeded.
- Water (`render6/water.ts`): one material for pools and site water, small moving ripples on top faces.
- **Fix:** swimming pools in the site were hidden under the ground (4.0 bug); they are now dug out. Basins fully
  inside a lot are cut with an exact triangulation (no saw-tooth edge).
- Tests: unit 216; e2e t_v6_site 16/16; t_site 44, t_site_sheets 23, t_v4_site 16, t_v5 38 all pass.

## Phase 4 (urban concept tools) — commit c55544d

- New category "תכנון עירוני: רחובות, ייעודים ובינוי (6.0)": road (carriageway, raised sidewalks with a curb, lane
  markings), shared street, crosswalk, building mass (floors × floor height, units by average size), six land-use
  zones (residential, commercial, mixed, public, open space, road).
- Plan drawing for all of them; 3D: roads with sidewalks and lane lines, building masses with floor bands and glass.
  Height of a mass is exactly floors × floor height.
- Generators (one undo step each, real editable elements): trees and lamps along a street, fill parking in an area,
  small neighbourhood (main and side streets, plots, parks every N plots, two building bars per plot).
- Zoning table: area and % per use, built area, FAR, units, items outside the lots.
- Every urban panel carries the note: concept planning for illustration only, not an approved plan, not a
  regulation, zoning or parking-standard check, not an engineering approval.
- Tests: unit 223; e2e t_v6_urban (new lot, neighbourhood, table, undo/redo, street furniture, 3D, walk). run-all.sh
  runs t_v6_site and t_v6_urban.

## Phase 5a (styles, furnishing, alternatives, templates) — commits 0deafa0, 0dbbe80

- 14 styles (`building/styles6.ts`): floors (planks along the long side), wall surfaces through the 5.0 surface engine
  (wet rooms get the wet finish, one accent wall behind the bed or sofa), ceilings (rustic beams), furniture
  materials by slot role, curtains, light colour. Scope: one room, all rooms of a level, the whole house. Locked
  walls and items are skipped. Walls, openings and sizes are never touched. One undo step.
- Preview before / after rendered from the project (offscreen snapshot with focus on the rooms), then apply.
  "Keep the current design as an alternative" is on by default.
- Rule-based furnishing (`building/furnish6.ts`) for 12 room uses (by name or chosen): wall-hugging placement with
  front clearances, door and window zones, curtains first, armchairs facing the sofa, dining sets, beds with night
  stands, kitchen runs. Items carry `auto` so a re-run replaces only its own items. Missing items are reported.
- Layout check: overlap, outside the room, door blocked, window blocked, narrow passage (fixed clearance table).
  Labelled as a basic illustrative check.
- Alternatives (max 12): name, picture, compare with the current design, restore (finishes and furniture only).
- Template library (`document/templates6.ts`): 14 templates (5 houses incl. the seaside house, apartment, 3 rooms,
  garden, park, lane, neighbourhood, compound). Home card "תבניות והשראה" opens a gallery; previews are rendered in
  the browser from each template's data, one after another. Opening one makes an ordinary project with fresh ids.
- Tests: unit 251 (v6design 12, building templates 8, site templates 5, registry 3); e2e t_v6_design 39/39 (added
  to run-all.sh).

## Phase 5b (draft plan detection) — commit 8fed840

- `building/detect6.ts`: local, free detection on a calibrated background image (no service, no network): Otsu
  threshold, horizontal / vertical runs, merging across gaps, gaps classed as door, window or junction, ends joined,
  short loose marks dropped, rooms from closed light areas. Sizes rounded to 10 mm.
- Panel "טיוטה משוערת מהרקע" (after calibration only): draw a dashed orange draft over the image, then add it to the
  plan as real walls, openings and rooms (one undo step, the new walls stay selected for checking) or discard it.
  Every message says it is an estimate that must be checked; nothing is invented where the image shows nothing.
- Limits: straight horizontal and vertical walls only, door swings are not read, windows are missed when walls are
  drawn as two lines, text and furniture can create short pieces.
- Tests: unit 6 (synthetic house: 6 walls, 1 window, 2 doors, 3 rooms); e2e t_v6_import (calibrate, detect, accept,
  undo / redo, dado band).

## Phase 6a (limits left from 5.0) — commit 1810dc8

- Basins: a real bowl with a hole in the top for the basin, the double vanity and a new inset basin
  (`basin-inset`, cuts its worktop) and a hanging vanity cabinet with a top.
- Wall design over part of the height: "כל הגובה / עד גובה / מגובה ומעלה / רצועה" for the clicked surface, room part
  or whole wall side; the bands are listed and can be removed. The other side of the wall and other rooms are not
  touched.
- Domes and vaults: corners share one thickness, so the steps between pieces went from 333–573 mm to under 1 mm
  (faint shading lines remain on the vault).
- Tests: unit 6 (fail on the old roofs.ts).

## Phase 6b (submission sheets) — commits 484c15d, d368876

- Studio "הוספה לגיליון ההגשה": the rendered image is kept as a JPEG in the sheet's 3D-view item, placed where it covers
  nothing (or on a new A3 sheet "גיליון הדמיה"), and marked as a studio image so it is not re-taken.
- Building 3D-view items can use the realistic look (6.0 materials, light and shadow).
- "הדפסה על דפי A4 להדבקה" (A3–A1, building and site): an assembly page with the grid, then one A4 page per window
  with glue strips, cut lines, registration crosses, page labels and a 50 mm check bar. Pictures are embedded only on
  the pages they reach (15 pages with a studio image: about 3 s).
- PDF text: percent and degree signs stay with their number in Hebrew sentences.
- Tests: unit tiles6 3, studioSheet 3, bidi +1; e2e t_v6_sheets 9.

## Phase 6c (dark look) — commit ded501b

- Dark tokens, the switch in the home and project bars, kept per browser; light look unchanged. Drawings, sheets,
  prints and PDFs stay on white paper. See `design-system.md`.
- e2e t_v6_theme 16 (contrast measured: text 15.3:1, hints 5.5:1, accent 7.2:1).

## Phase 6d (release checks and docs) — commits 2bebbea, 2a07888 and the docs commit

- Version label "גרסה 6.0" on the home screen (package.json 6.0.0).
- Performance mode: no multisampling, and the colour grade pass runs only when a grade is set (software orbit
  11.3 → 13.7 fps).
- Seaside demo: the kitchen camera now looks into the kitchen (it faced a side wall).
- Full browser regression: 514 checks in 24 suites, all pass; unit 270; ruler 99.991 mm.
- Upgrade / rollback 5.0 ↔ 6.0 in one browser profile: 70/70 (16 projects made by 5.0 stay byte-for-byte equal;
  6.0 fields survive a save by 5.0). Script and result: `verification-6.0/` in the project files.
- Offline single file: 0 external requests. Metrics: see `TECHNICAL.md`.
- 5.0 backups checked (branches, bundle, site archive) and untouched.
- Docs: `docs/guide-he.md` (1.0–6.0), `docs/chatgpt-tutor-he.md`, `CHANGELOG.md`, `docs/v6/TECHNICAL.md`, README.

## Next

PR to main, not merged. Merge and publish only on the user's explicit approval.
