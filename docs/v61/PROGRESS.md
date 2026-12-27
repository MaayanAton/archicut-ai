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
- [ ] 1d Measurements
- [ ] 1e Spa tubs

## Development page
`npx vite --port 5199` then `/lab2.html`: renders a building or a site to an image from a script (`src/render6/lab2.ts`).
It is not part of the build.
