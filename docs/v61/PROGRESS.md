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

## Stage 3: materials, furniture, nature
- [x] 3a Detailed furniture. 202 designs of real furniture (`src/library/designs.json`), from photographed models under open
      licences (Amazon Berkeley Objects, CC BY 4.0; Poly Haven, CC0; credits in `src/credits`), simplified and packed by
      `scripts/library/` (`cook.mjs`: three levels of detail, pictures of colour, relief and roughness in WebP; `.acm` files
      in `public/library/models`, about 100 KB each) and photographed by our own light simulation (`thumbs.cjs`).
      A design is `Furniture.model` (optional; unknown ids are kept, older versions show the basic shape), `flip` mirrors it.
      `src/library/store.ts` brings the models in a worker, only those that are needed; `render6/models/design.ts` makes
      meshes that are joined with the rest; the final render uses the full models. Sizes: `designSize`, `fitDesign` (what
      hangs from a cable stretches the cable only). Parts are `Furniture.mats` / `colors` as before: dyed by colour, or any
      material of the catalogue. Plan symbols and hidden-line drawings come from outlines made with the model.
- [x] Library: shelves of designs (`Designs.tsx`), parts (`DesignSlots.tsx`), an offer to upgrade the basic items of a project
      (`UpgradeOffer`: place and sizes stay). `looks61.ts`: a matching set for each of the 14 styles, used by the automatic
      furnishing (`furnish6.ts`) and by "apply a style" (`styles6.ts`: designs of the style return to their own colours).
- [x] In an open plan nothing hangs or leans where there is no wall (`Edge.walls`, `backed`); plans draw rugs under the rest.
- [x] `viewpoints.ts`: the best places to photograph a room from (templates' cameras; the photo mode will offer them).
- [x] Pictures of the 3D model on sheets and thumbnails wait for the models (`modelsReady`, `pictureSolid`).
- [x] The offline file carries the library inside (`libraryInside()` in `vite.config.ts`, blocks `lib:<path>`): about 36 MB.
- [x] Large renders (over 4.3 Mpx) repeated parts of the picture in the wrong band: fixed in `tracer/job.ts`.

- [x] 3b Realistic materials. 42 seamless sheets (`public/library/surfaces`, 6.1 MB: colour + roughness, and height), most
      from photographs under open licences (ambientCG and Poly Haven, CC0; ABO, CC BY 4.0), some computed; made by
      `scripts/library/surfaces/{photo,made,scatter,pack}.py`. A material of the catalogue is a *recipe*
      (`src/surface/recipes.ts`): which sheet, how it is dyed to the chosen colour, how it is cut (planks, tiles, bricks,
      slats, stones, whole), joints, bevels, wear, gloss. `compose.ts` lays the pieces out from different places of the sheet
      (no visible repeat; the repeat of the pattern stays a whole multiple of the old `repeatMM`, so sizes never change).
      Workers (`worker.ts`, `store.ts`) compose and pack to BC7 (colour, roughness in alpha) and BC5 (slopes) with their
      smaller levels (`native/surface.c`), a small version first. `SurfaceMaterial` (`material.ts`) draws them.
- [x] The path tracer reads the same packed pictures (texture kinds 4 and 5, `M_SURF` in `native/tracer.c`), as fine as the
      camera needs (`seenBy().near`). Stills, sheet pictures and design previews wait for the surfaces (`surfacesOf`).
- [x] Samples in the material lists and the wall preview are real pieces of the surface (`card.ts`, `cardUrl`).
- [x] A picture that arrives is not a movement (`Live.renew`): the resting view takes arrivals in, at most a quarter of the time.
- [x] Quality levels choose the size of the pictures (`QUALITY.surfaces`); 'performance' keeps the simple look of 5.0.

## Development page
`npx vite --port 5199` then `/lab2.html`: renders a building or a site to an image from a script (`src/render6/lab2.ts`).
It is not part of the build.
