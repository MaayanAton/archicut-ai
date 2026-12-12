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

## Next

Phase 1: the engine in the 3D view (Building3D) with quality modes; then landscapes/time UI, cameras, walkthrough
with collision, render studio; site module; styles and auto-furnishing; plan import; sheets; tests; docs; PR.
