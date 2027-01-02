# ArchiCut AI 6.1 – technical notes

History and decisions: `PROGRESS.md`. Base: 6.0, `docs/v6/TECHNICAL.md` (what is written there and not changed here still
holds). User guide (Hebrew): `docs/guide-he.md`. Everything runs in the browser: no server, no account, no paid service.

Target computer: Intel Core i3-1215U, Intel UHD Graphics, 8 GB RAM shared with the graphics, Windows, Google Chrome.

## Two modes

| | Working view | Professional render |
|---|---|---|
| Where | `src/render6/` on the graphics card (three.js r187, WebGL2) | `src/tracer/` on the processor, in Web Workers |
| How | quick frames while something moves, a full frame when it stops, then the average of slightly moved frames (`live.ts`) | paths of light (C in `native/tracer.c`, compiled to WebAssembly SIMD), cleaned by the Open Image Denoise network |
| Time | milliseconds; a finished picture costs nothing | minutes, by size and level |
| Levels | נמוכה, בינונית, גבוהה, אולטרה, or automatic (`quality.ts`) | four levels of its own (`FINAL` in `ui/view3d/proStore.ts`) |

The automatic level starts from the name of the card (Intel UHD: middle) and follows the measured time of the frames; it
never goes above "high" by itself, and the answer is remembered for the computer (`localStorage`). The render does not use
the card at all, so a long one cannot reset it, and the picture is the same on every computer.

## Architecture (new or rebuilt in 6.1)

| Area | Files | What it does |
|---|---|---|
| Working view | `render6/{engine,live,batch,programs,finish,breath}.ts` | What is drawn when; meshes of all elements joined by material; the card's programs prepared ahead; one last pass for tone, colours, enlarging and averaging; chunks of work that go on in a hidden tab. |
| Professional render | `tracer/*`, `native/tracer.c`, `native/denoise.c` | Scene packer, workers, tiles, denoiser, files (PNG/JPEG with the print size). Look (exposure, white balance...) is applied after the render. |
| Light in rooms | `render6/light/*` | Workers follow rays from a 3D grid of every room; materials read it (`roomShader.ts`). Up to 32 lamps a room with shadows; only rooms that an edit touches are computed again. `around.ts`: what shiny things mirror; `cloth.ts`: light through curtains. A house that is closed from above has one light for the view from outside and from inside (`underRoof` in `render6/buildingScene.ts`). |
| Lamps outside | `site/lights.ts`, `render6/{siteLamps,light/field}.ts` | Up to 255 lamps at once at every level. |
| Surfaces | `surface/*`, `native/surface.c`, `public/library/surfaces` | 42 photographic or computed sheets; a material is a recipe (sheet, dye, cut, joints, bevel, gloss); workers lay the pieces out and pack them to BC7 / BC5. Sizes of patterns are those of the catalogue. |
| Drawn patterns | `materials/{texture,papers,ink}.ts` | Wallpapers and decorated tiles drawn from curves at the size that is needed. |
| Furniture | `library/*`, `public/library/models`, `render6/models/*` | 202 designs made from open 3D models (three levels of detail, 100 KB each on average), brought only when needed; kitchens, baths, beds, tubs and lamps built by code. |
| Sky, land, plants | `render6/{atmosphere,clouds,sky,sun}.ts`, `render6/land/*`, `native/land.c`, `render6/plants/*` | Computed atmosphere, 18 landscapes, a looked-after yard around the project, grass, grown trees. |
| Roofs | `building/{roofs,roofShell,roofGlass}.ts`, `render6/roof/*` | Curved roofs of one thickness with smooth normals, glass parts, windows in a roof of any form, real tiles. |
| Doors | `building/{doors61,openingSolids}.ts` | Pocket doors, how far every door stands open. |
| Stairs, storeys | `building/{stairs,stairTools,wallTops}.ts` | Straight, with landings, curved, spiral, floating; railings; copying a storey; walls up to the roof. |
| Measuring | `measure/*`, `building/{measures,measureEdit,yardMeasures}.ts`, `site/measures.ts`, `ui/measure/*` | Kinds, snapping, points that stay with the edge they sit on, typing a size, chains of dimensions. |
| Walk | `building/{walk,walker,tour,walkOut}.ts`, `site/{walk,tour}.ts`, `ui/view3d/walkControl.ts` | Where one can stand, the way through all rooms, doors that open by themselves. Turning the view by hand stays above the ground: `ui/view3d/orbit.ts`. |
| Neighbourhood, garden | `town/*`, `site/{around,streets,townLib,gardenLib}.ts`, `building/{outside,around61,yard}.ts` | Houses, cars, streets, gardens; made again the same from a few numbers. `town/dress.ts`: the plain buildings of a site as houses in detail, only for the look and only when asked. |
| Photo | `photo/*`, `building/{viewpoints,framing}.ts`, `render6/{lens,meter}.ts`, `ui/view3d/PhotoPanel.tsx` | Angles that are judged before they are offered, a lens in mm with upright walls, light meter, depth of field, series in a ZIP. |
| Video | `film/*`, `ui/view3d/Film*.tsx` | Stops joined by a walk, a flight or a melt; every frame drawn by itself, encoded by the browser (WebCodecs, H.264) and written by `film/mp4.ts`. |

The engine and the render never change the model: no size, shape or position is changed for the look.

### Rules that are easy to break

- **Things on the ground** are moved towards the camera by a fixed step (`ON_GROUND` in `site/three.ts`, `NEARER` in
  `render6/land/view.ts`), never by `polygonOffsetFactor`: that multiplies with the slope, and upright sides seen along
  themselves are then drawn through walls.
- **Pieces of one wall** overlap by half a millimetre (`LAP` in `building/three.ts`); edges that only touch leave pinholes.
  Bars of a glass roof at its ends stand 6 mm before the wall (`PROUD` in `building/roofShell.ts`).
- **Shared things** (materials, textures, groups that are kept for the next view) must not hold on to a closed view:
  `render6/release.ts`. A renderer is opened with `viewOpened()`, a group that is kept is marked with `stays()`.
- **Long work** pauses only with `render6/breath.ts`: timers of a tab that is not seen run once a second or once a minute.
- **The place of a point in the rooms** (`roomOf` in `render6/light/roomShader.ts`): with several samples in a pixel its
  middle can lie beyond the edge of a wall, so upright faces belong to their room a little beyond its height.
- **Passes that draw the scene with materials of their own** (contact shadows, depth of field) know nothing of pictures that
  cut a shape out: what goes through `plainly()` in `render6/engine.ts` must say whether leaves take part.
- **The shader of the contact shadows** is the one of three.js with four places changed by their text (`render6/contact.ts`):
  surfaces count less with their distance instead of ending at a line, and every frame of an averaged picture looks in
  other directions. With a new version of three.js `contact.test.ts` says whether these places are still there.
- **Green light** beside lawns is calmed in the tracer (`calm()` in `native/tracer.c`) and in the light of rooms, so white
  walls stay white.

## Native parts

`native/*.c` are compiled by `native/build.sh` (clang, wasm-ld) into `*.wasm.ts` (base64 inside TypeScript), so the site
and the offline file need nothing at run time. They are in the repository ready-made; the compiler is needed only after a
change of the C code. Parts: `tracer` (paths of light), `denoise` (the network), `surface` (laying out and packing
pictures), `land` (ground, grass colours, views over the landscape).

## Data (all optional, no change of the file version)

- `BuildingData`: `measures`, `measureView`, `units`, `film`, `around`, `yard`; `viz` has more fields (sun by hand,
  lamps inside and outside); `cameras` keep lens, exposure, depth of field.
- `SiteData`: `measures`, `units`, `around`, `film`.
- `Opening`: `pocket`, `open`, `leafGlass`; `Roof`: `profile`, `sides`, `openBelow`, `under`,
  `windows`, `walls`, `glass`; `Room.ceiling.cove`.
- `Furniture`: `model` (a design), `flip`, `opt` (choices of an item), `light` (on, dim, tone).
- New behaviour is never a new value of an old field, because older versions drop values they do not know. 6.0 shows a
  pocket door as a sliding door, a design as the basic shape of its item, and keeps the fields it does not know.
- `migrate.ts` (building and site) checks every field on load. What the building is not made of is listed in `NOT_BUILT`
  (`building/model.ts`), so a change of it keeps the built model.

## Compatibility and rollback

- 6.1 adds one demo once (meta `seeded-v61-demos`). Opening a project of an older version, in the plan or in 3D, writes
  nothing. Measures, areas and positions are what they were; the look is better, because the engine is.
- After a return to 5.0 or 6.0 the 6.1 projects open there: a pocket door is shown as a sliding door, a detailed design as
  the basic shape of its item, and fields that the older version does not know stay in the file, also after it saves.
- Checked in one browser profile, old → 6.1 → old → 6.1, with a project made in the real 5.0 interface and with a house
  and a site that use every new field (measures of every kind, an open pocket door, a film, lamps in the garden, a
  neighbourhood): `verification-6.1/upgrade_rollback.cjs` in the project files. Projects are compared byte for byte, and
  field by field after every save.
- Rollback after a merge: revert the merge commit on `main` (the "Publish site" workflow then publishes the version
  before). Data needs no change either way. Code backups: branches `backup/v5.0.0`, `backup/v5.0.0-site` and the archive
  of 6.0 in the project files. Projects themselves live in the browser: "גיבוי כל הפרויקטים".

## Tests

- Unit: `npx vitest run`. Types: `npx tsc -b`. Lint: `npx oxlint src e2e`.
- Browser: `npx vite preview --port 4173 --strictPort`, then `bash e2e/run-all.sh` (one after the other), or single suites
  with `BASE=<address> node e2e/<suite>.cjs`. They click like a person does, look at the pixels of the pictures, and open
  the files that the app saves (PNG sizes and DPI, pages of a PDF, frames and length of an MP4).
- The 3D view in the tests is drawn by SwiftShader (software). `e2e/view_lib.cjs`: `atLevel` chooses a level, `lit` waits
  until the light of the rooms is there, `calm` until the picture rests.
- SwiftShader places corners on 1/16 of a pixel (`SUBPIXEL_BITS` 4; graphics cards have 8), so a strip that is long and
  thinner than a pixel can get a wrong depth and show as a row of dots through a wall. It is not in the model.
- Development pages `lab.html` and `lab2.html` (only under `vite dev`, not in the build) draw one scene at any level,
  compare with the professional render and measure parts.

Last full run, on the final build: 1,051 unit tests, 1,076 browser checks in 54 suites (562 of them new), ruler
99.991 mm of 100, upgrade and rollback 83 (6.0) and 80 (5.0) checks, offline file without a single request.

## Metrics (same machine, headless Chromium, software WebGL)

Software is far slower than any graphics card; the numbers compare builds, they are not speeds of a real computer. The
working view of 6.1 draws more (light in the rooms, detailed furniture) and is compared at its own levels. Project:
"בית פרטי דו־קומתי" (a demo of 3.0 that all versions have). Script: `verification-6.0/metrics.cjs` in the project files.

| | 5.0 | 6.0 low | 6.0 middle | 6.1 low | 6.1 middle | 6.1 high |
|---|---|---|---|---|---|---|
| Home screen ready after reload (median of 3) | 0.3 s | 0.4 s | 0.4 s | 0.5 s | 0.5 s | 0.5 s |
| 3D tab to its first picture | 0.7 s | 3.5 s | 5.9 s | 7.0 s | 12 s | 24 s |
| Pictures per second while a hand turns the view without a pause | 16 | 4.8 | 2.1 | 4.5 | 1.5 | 1.1 |
| JS heap on the home screen | 24 MB | 27 MB | 16 MB | 27 MB | 38 MB | 60 MB |
| JS heap with the 3D view open | 27 MB | 28 MB | 30 MB | 77 MB | 106 MB | 140 MB |
| Main script (gzip) | 541 KB | 811 KB | | 1,511 KB | | |
| Library of models and surfaces, brought when needed | – | – | | 30 MB in 486 files | | |
| Offline single file | 5.7 MB | 6.4 MB | | 50.2 MB | | |

In software every triangle and every pixel is paid for by the processor, and the first picture also waits for the programs
of the card to be compiled there. In motion the working view lowers the number of pixels by itself (`Pace` in
`render6/live.ts`), and the automatic choice takes a lower level when that is not enough. The rest is done for a real card:
at most some 150 draw calls and 0.6 million triangles for this house at the middle level. The memory of the 3D view comes
back when it is closed (`t_v61_memory`). `orbit.cjs` and the results are in `verification-6.1/` in the project files.

## Known limits

- Not tried on the target computer, on a real graphics card, on Safari, or on a real phone, tablet or touch screen. The
  budget of every level comes from counted work (triangles, draw calls, memory) and from runs in software.
- The professional render takes minutes, by size and level, and leaves two threads of the processor to the page and the
  system (`threadsFor` in `ui/view3d/proRun.ts`). Light that is bent through curved glass or water onto other things
  (caustics) is not followed.
- The working view comes close to the render but is not it: walls in the shade beside a sunny terrace are darker, because
  light that comes back from the ground outside is followed only in the render.
- Walls are straight. Curved roofs, like the sloped ones, are made over the rectangle around their outline.
- No import of DWG, DXF, GLB or SketchUp files, and no sound in the video.
- Without an H.264 encoder (browsers other than Chrome and Edge) the video is recorded as WebM or as the MP4 that the
  browser offers, in real time.
- Neighbours, streets and landscapes are an illustration, not a map. The sun goes by solar time. The app does not check
  building rules, statics or safety.

## Offline file

`npm run build:single` makes one HTML file with everything inside (library of models, surfaces, workers, WebAssembly).
Opened from a disk it makes no request to any network.

## Licences

Sources, licences and credits are in `src/credits/credits.ts`; the app shows them ("קרדיטים ורישיונות"), and
`THIRD_PARTY.md` is made from them by `node scripts/licences.mjs`.

