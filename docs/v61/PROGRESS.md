# Version 6.1: work log

Read this first when resuming. Base: 6.0 (`cd01ca7`, not merged). Branch: `claude/project-thread-67ptwq`.
Nothing here is merged or published without the owner's explicit approval.

## Rules that hold for every change
- All new data fields are optional and there is no file version bump. Older versions drop unknown *variants*, so new
  behaviour is a separate optional field (validated in `migrate.ts`), and older versions show the nearest thing they know.
- A project made before 6.1 looks and measures the same until it is edited.
- Target computer: Intel Core i3-1215U, 8 GB RAM shared with Intel UHD graphics, Chrome. Work mode must stay light; the
  professional render may take its time.

## Stage 1: requests from real use
- [x] 1a Ground surfaces (site): one shared ground grid, surfaces cut out of each other in the plan's drawing order
      (`src/site/drape.ts`, `src/site/order.ts`): no lawn through a path.
- [x] 1a Floors (building): floor zones cut each other (`openFloors` in `model.ts`, `src/geometry/polybool.ts`), and
      sunken pools open the slab and the floors over them (`src/building/sunken.ts`).
- [x] 1b Pocket doors and the open / closed state of every door (`doors61.ts`, `openingSolids.ts`, `Door61.tsx`).
      A pocket door is stored as a sliding door with `pocket`, so 6.0 shows an ordinary sliding door.
- [x] Walls in 3D: pieces of one solid that touch are welded (`three.ts`), no light seams around openings.
- [x] 1c Round roofs, skylights, glass roofs. The stripes at the sides came from a thickness measured straight up (four
      times too thick at a steep foot), strips of equal width and flat shading. Now `roofShell.ts` builds the curve by its
      turning angle with one real thickness and smooth normals. `roofGlass.ts`: glass parts between bars and windows cut
      into a roof of any form. Panels: `Roofs61.tsx`. Elevations draw a curved surface by its outline (`curveEdges`) and
      put windows in front of their slope (`seatOf` in `section.ts`).
- [x] 1d Measurements. `src/measure/`: kinds, snapping, points that stay attached to the edges they sit on (`anchor.ts`:
      a measured point is found again when a wall moves). `building/measures.ts`: what can be snapped to, sizes of rooms and
      items, automatic dimension chains. `building/measureEdit.ts`: typing a number moves the wall, the opening, the item or
      the ceiling (`levels.ts` raises what is above). UI: `ui/measure/`, `PlanEditor`, `SectionCanvas`; 3D: `ruler3d.ts`
      (not saved). Units of a project: `d.units` (m / cm, typed values may carry a unit). Sheets, PDF and print include them.
- [x] Elevations: pieces of one flat face show no seams between them (`flatFaces.ts`).
- [x] A change that does not touch the building (a dimension, a sheet, a title) keeps the built model (`NOT_BUILT`).
- [x] 1e Spa tubs (`building/spa.ts`): round / oval, square, rectangular; raised, half sunken, sunken (`opt.set`); seats,
      rim, bubbles; cladding, shell, water colour (`FurnItem.water`: a slot that is water and has only a colour). Detailed
      model `render6/models/spa.ts`, water `render6/spaWater.ts` (relief, foam, colour filter, bubbles, glow by `NIGHT`).
      The lamp sits under the water and has a short reach (`LightDef.at`, `.reach`, `.temp`). The old `spa-round` is hidden
      from the library but still drawn. Pieces at one depth keep the model's order in sections; earth opens around pools.

## Stage 2: two modes, a fast working view and a professional render
- [x] 2a/2b Professional render: a path tracer of our own on the processor, in Web Workers (`src/tracer/`, the core in C
      compiled to WebAssembly SIMD: `native/`, `native/build.sh`), cleaned by Intel's Open Image Denoise network (weights
      under Apache 2.0, our own runner). It never touches the graphics card, so a long render cannot reset it, and it is
      the same on every computer. Four final levels of their own (`FINAL` in `ui/view3d/proStore.ts`). The look (exposure,
      white balance, contrast...) is applied after the render and changes at once.
- [x] 2c Working view. `render6/live.ts` decides what is drawn when: quick frames while something changes (no effects, a
      share of the pixels that the card can fill in time, enlarged by a sharp filter), a full frame when it stops, then an
      average of slightly moved frames (smooth edges, soft shadows, contact shadows). A finished picture costs nothing.
      `render6/batch.ts` joins the meshes of all elements by material (an edit takes only its own parts out at once and
      joins them again in the next pause). `render6/finish.ts`: tone curve, colours, enlarging and averaging in one pass.
      The shadow map is drawn only when something in it changed.
- [x] `render6/programs.ts`: the card's programs are asked for ahead and prepared side by side; until they are ready the
      view keeps its last picture and says "מכין את התצוגה…". The number of lamps of each kind never depends on the camera.
- [x] Levels: נמוכה, בינונית, גבוהה, אולטרה (ids unchanged) and automatic: starts from the card's name (Intel UHD: middle),
      then follows the measured time of the frames; never above "high" by itself; remembered for the computer.
- [x] The toolbar of the 3D view: one "תצוגה" card for what is shown (levels, roofs, ceilings, furniture, names, shadows,
      cut, projection, quality); night is a button of the hours bar.
- [x] `buildModel` keeps the solids of items that did not change: dragging one item does not build the others again.

## Development page
`npx vite --port 5199` then `/lab2.html`: renders a building or a site to an image from a script (`src/render6/lab2.ts`).
It is not part of the build.
