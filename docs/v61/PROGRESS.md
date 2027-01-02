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
- [x] Quality levels choose the size of the pictures (`QUALITY.surfaces`).

- [x] 3c Sky, land, plants, roofs, kitchens, baths, beds.
      Sky (`render6/{atmosphere,clouds,sky,sun}.ts`): colours from a computed atmosphere for every height of the sun, four
      kinds of clouds. Land (`render6/land/*`, `native/land.c`): 18 landscapes computed around the project (hills, sea with
      waves, fields, woods), the near ground with one grain for near and far, blades of grass near the camera
      (`meadow.ts`), trees from pictures of our own grown trees and real ones near by (`trees.ts`), and holes where the project
      digs (`groundHoles.ts`). Plants (`render6/plants/*`): grown stems and twigs with cards of real leaves; the same plants in
      the final render. Roofs (`render6/roof/*`, `materials/roofTile.ts`): seven coverings with real tiles, ridges, valleys;
      sizes unchanged. `kitchen61.ts`, `furniture61.ts`: fronts, appliances, taps, bathrooms and small things of the house;
      dressed beds with computed cloth.

## Stage 4: light
- [x] Settings (`src/ui/view3d/LightPanel.tsx`, fields in `BuildingData.viz`): hour, sun placed by hand, lamps inside and
      outside each with strength and tone, clouds. Lamps have `light = {on, dim, temp}`.
- [x] Real light in the rooms of the working view (`render6/light/*`): workers follow rays from every place of a 3D grid of
      each room (`baker.ts`, passes of 32, 96, 384 rays), the materials read it (`roomShader.ts`: ambient light with
      direction, sun on the floor, up to 32 lamps a room with shadows from `shades.ts`). An edit computes only the rooms it
      touches. `withLight()` must be called by every lit material with a shader of its own; its values are given even when the
      light is off (three.js keeps one list per material for all its programs).
- [x] Hidden light in ceilings (`cove61.ts`), LED strips in 25 kinds of furniture and 17 lamps (`lights61.ts`), dark nights with
      eyes that get used to them (`eye.ts`), mirrors and shiny things that show their room (`around.ts`, `lookout.ts`).

## Stage 5: storeys, stairs, walk
- [x] Stairs (`stairs.ts`, `stairTools.ts`): straight, with landings, curved, spiral, floating; six ready looks; treads, sides,
      railings of glass, bars, cables or panels, handrails, LED under the treads; height follows the storey, warnings
      are advice and never say that a stair meets a code. Plans show the flight cut at eye height, both directions, and the
      floor opening. A storey can be copied with its stairs, slab and roof.
- [x] Walls reach the roof (`wallTops.ts`, `Roof.walls`): on for new roofs; older roofs get a note with one button.
- [x] Walk (`walk.ts` places one can stand on, `walker.ts`, `tour.ts` the way through all rooms, `ui/view3d/walkControl.ts`,
      `WalkCard.tsx`): keys, a click on the floor, a list of rooms, a small map, a guided tour, doors that open by themselves
      (`render6/walkDoors.ts`; the project's doors stay as they were set).
- [x] The lowest quality level shows the same materials as the others, without relief and coats (`v6.lite`).

## Stage 6: neighbourhood, gardens, landscapes, light outside
- [x] Houses and cars (`src/town/{form,mesh,mats,windows,paints,parts,cars}.ts`, kinds in `src/site/townLib.ts`): seven styles of
      houses from numbers (sizes, storeys, colours), six kinds of cars. In the plan, in 3D, in sections and elevations.
- [x] Streets (`src/site/streets.ts`, `town/streetMesh.ts`): one net with crossings, pavements, kerbs, parking, crossings for
      people, trees; `StreetPanel.tsx`. Ground is cut where a street passes (`render6/land/cut.ts`).
- [x] A neighbourhood around a project by one tick (`town/around.ts`, `plots.ts`; `building/outside.ts` for a house,
      `site/around.ts` for a park or a compound): six kinds, made again the same from a few numbers (`around` in the project,
      never stored as elements unless the person asks to keep it). Neighbours that stand before the camera are left out
      (`render6/inTheWay.ts`, `outside.ts`), their shadow stays only where it reaches the project.
- [x] The garden of a house (`town/own.ts`, `ownStyles.ts`: five styles) and the tab "פיתוח שטח" (`YardTab.tsx`, `building/yard.ts`):
      drawn by hand with the tools of a site; `yard` and `lot` in the project.
- [x] Garden furniture, play equipment, park buildings: 44 detailed shapes (`town/{garden,play,park}.ts`).
- [x] Plan, sections, elevations and sheets show the garden and the neighbours (`building/render/outside.tsx`,
      `aroundBSheet`, sheet fields `outside`, `reach`, `behind`).
- [x] Walk from the street to the house, and in parks and compounds (`building/walkOut.ts`, `site/{walk,tour,views}.ts`).
- [x] Measuring in sites and in the garden of a house (`site/measures.ts`, `building/yardMeasures.ts`).
- [x] Light outside (`site/lights.ts`, `render6/siteLamps.ts`, `render6/light/field.ts`): up to 255 lamps at once at every quality
      level; LED in paths, spots that aim at the nearest tree, strength and tone for every lamp.
- [x] Houses in the far landscapes (`render6/land/{settle,homes}.ts`).
- [x] Rooms without a lamp get real ceiling lamps by one button (`building/autoLights.ts`).
- [x] Keys: undo, Delete and Esc also work while a tick box or a slider has the focus (`ui/keys.ts`).
- Browser: all 43 suites passed on the build of 2027-01-02 (one needed a second run: three suites side by side were too slow for it).

## Stage 7: photo mode and video
- [x] The studio has two tabs, `ui/view3d/PhotoPanel.tsx` (pictures) and `FilmPanel.tsx` (video), which borrow the camera of
      the view (`photoHost.ts`, `filmHost.ts`) and give it back as it was. The frame in the view is exactly the file: the
      camera's picture is shifted into the free part beside the panel (`LensCamera.seat`), its darker edges too
      (`FinishPass.frame`).
- [x] Angles to take pictures from (`photo/angles.ts`): rooms (`building/viewpoints.ts`), the house from its best sides, from
      above, every storey without what lies over it, balconies, the garden. Each one is judged before it is offered
      (`building/framing.ts`: what is seen, depth, windows, what stands in the way). Small pictures of them are made while the
      view rests; a light meter (`render6/meter.ts`) sets the exposure, so dark rooms can be seen.
- [x] A lens in mm with upright walls (`render6/lens.ts`), steps of the camera, exposure, depth of field by a click, colours.
      Saved angles keep all of it (optional fields of `SavedCamera`).
- [x] A series: several saved angles are rendered one after the other (`series.ts`, `SeriesWindow.tsx`) and downloaded as one
      ZIP (`photo/zip.ts`). Long work goes on in a tab that is not seen (`render6/breath.ts`: no timers there).
- [x] Video (`src/film/*`): stops joined by a walk, a flight or a melt (`plan.ts`), made by itself from the project
      (`source.ts`), with titles, hours that change, speed and length of stops; stored as `film` in the project. Every frame is
      drawn by itself and encoded by the browser (WebCodecs, H.264), our own MP4 writer (`mp4.ts`) puts it into a file: no
      dropped frames on a slow computer. Works in the offline file too.
- [x] The strip of the hour keeps to the part of the view that no panel covers (`.hud-area`).

## Stage 8: documents, review, checks
- [x] Guide (`docs/guide-he.md`): chapters for 6.1, questions and answers, lists of everything new in 6.0 and 6.1, lesson 13 that
      the suite `t_v61_lesson` follows step by step in the app, the demo house of 6.1, limits as they are now.
- [x] Demo and template "בית משפחה עם גג מעוגל וכיפת זכוכית" (`building/demo61.ts`): added once (meta `seeded-v61-demos`), by
      the app's own functions. Sample values only.
- [x] Pictures of all demos and templates looked at, by day and by night, in the view and in the render; what was found was
      repaired: cover of made beds, twelve wallpapers drawn anew, cushions, hedges, kerbs, arches, garden furniture in
      detail, pictures on walls, green light beside lawns (`calm()` in the tracer and in the light of rooms), light through
      thick curtains (`render6/light/cloth.ts`).
- [x] Buildings of a site can be shown as houses in detail (`town/dress.ts`, `DressPanel`): only their look; size, height and
      place stay, and a building of an older project stays a plain body until it is asked for.
- [x] Automatic furnishing: no cupboard before a window, nothing in the way of a door, curtains that stand open, and bathrooms
      with free space before every fitting (`furnish6.ts`, `baths61.test.ts`: 67 of 70 sizes are complete).
- [x] Angles to take pictures from: small rooms from their door, halls that show their stair, no wall or door at the edge, a
      raised camera where a hedge hides the garden (`building/{framing,viewpoints}.ts`, `photo/angles.ts`).
- [x] Depth: what lies on the ground is moved by a fixed step only (`ON_GROUND` in `site/three.ts`, `NEARER` in
      `render6/land/view.ts`). A factor of the slope drew upright sides of beds through walls, and lawns over doorsteps.
      Guarded by `site/covered.test.ts`. Pieces of a wall overlap by half a millimetre (`LAP`), the end bars of a glass roof
      stand before the wall (`PROUD`).
- [x] The plan opens on the house itself, at a size that can be read: every side keeps only what its own chain of dimensions
      needs (`autoDimSides` in `building/measures.ts`, `Sides` in `ui/PanZoomCanvas.tsx`). Esc ends the walk and gives the
      former view back.
- [x] Memory: closing the 3D view, a film or a render gives everything back (`render6/release.ts`), guarded by the suite
      `t_v61_memory`. A film and a render go on at the same speed in a tab that is not seen. A short notice stays until it
      could really be seen (`ui/common.tsx`).
- [x] The demos and templates of 6.0 and 6.1 come with furniture in detail (`inDetail` in `building/designItem.ts`).
- [x] The light meter of the studio works with the light the picture was drawn with, also while the light of the rooms is
      worked out again (`shownAt` in `render6/light/rooms.ts`); before, a room that was chosen first was far too bright for
      some seconds. Guarded by `t_v61_photo_back`.
- [x] Reading and keyboard: a scan with axe-core (WCAG 2.1 A and AA, 15 screens, both themes) found one grey that was too
      light for small text (`--ink-3`), project cards that only a mouse could open, and lists of tabs with a tick box inside.
      All three repaired and guarded by `t_v61_access`. This is not a certificate of accessibility: drawing itself needs a
      pointer. The home screen has a window about privacy (`PrivacyDialog`): what is kept, where, and what the host logs.
- [x] A pocket door that is dragged along its wall stops where its pocket ends, and before a click the plan shows where the
      door and its pocket will be. The label of a measured room stands clear of the room's name (`clearOfName`).
- [x] One light for the house from outside and from inside: with all storeys shown under a roof (`underRoof` in
      `render6/buildingScene.ts`), the ceilings are there for the light also while they are not drawn. A walk, a film or a
      picture of a room finds the light of the rooms ready instead of having it worked out a second time
      (`data-baked` counts, guarded by `t_v61_walk`). Flats without a roof, a single storey, a cut view and a house whose
      roof is hidden keep a light of their own.
- [x] Glow at the two upper levels (`expose()` in `render6/engine.ts`): by day, seen from a room, everything that lies in
      the sun outside was brighter than the limit of the glow, and a white veil covered windows and the walls around them.
      The limit now follows the eye; at night lamps glow as before. The sun itself counts as no more than four times that
      limit, so that it does not veil half a room from a window.
- [x] Contact shadows (`plainly()` in `render6/engine.ts`) leave out what is cut out by its picture: their pass knows nothing
      of the picture, drew every leaf of a plant as a whole card, and a jagged frame stood on the wall behind it.
- [x] A dark patch with sharp sides at the foot of a dome that covers a whole house, seen from the side at the height of the
      roof, and dots around chair legs and cupboards: both came from the shader of three.js for contact shadows. It took a
      surface whole up to 90 cm in front of a point and not at all beyond that, and it looked in the same directions in every
      frame of an averaged picture. Now a surface fades out with its distance, and every frame has its own directions
      (`render6/contact.ts`, guarded by `contact.test.ts`).
- [x] Single bright dots along the line between ceiling and wall, in quick frames and far away: with several samples in a
      pixel its middle can lie above the ceiling, and such a point of the wall had the light of outside. Upright faces now
      belong to their room a little beyond its height (`roomGive` in `render6/light/roomShader.ts`).
- [x] Turning the 3D view by hand stops a little above the ground (`ui/view3d/orbit.ts`): from below it one saw only treetops
      and sky. A saved camera that is lower stays where it is, a basement that is shown alone can be looked at from its own
      height, and parallel views are free. Guarded by `orbit.test.ts` and `t_v61_live`.
- [x] A window that closes gives the keyboard back to the button that opened it (`useWayBack` in `ui/common.tsx`), and the
      windows over the whole app (render, series, film) take it while they are open. Guarded by `t_v61_access`, `t_v61_render`.
- [x] Final round on the final build: all unit tests, all 54 browser suites, upgrade and rollback against 6.0 and 5.0, the
      offline file without a network, and a clean clone built exactly as the publisher does it (`npm ci`, `npx vitest run`,
      `npm run build`), which gives the very same files. Numbers: `docs/v61/TECHNICAL.md`.
- [ ] Waiting for the approval of the person who asked for this version. Nothing is merged and nothing is published.

## Development page
`npx vite --port 5199` then `/lab2.html`: renders a building or a site to an image from a script (`src/render6/lab2.ts`).
It is not part of the build.
