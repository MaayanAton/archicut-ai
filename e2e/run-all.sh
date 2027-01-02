#!/bin/bash
# Runs every browser test against the app at $BASE (default http://localhost:4173/).
export LANG=C.UTF-8 LC_ALL=C.UTF-8
cd "$(dirname "$0")"
fail=0
for t in t_projections t_section t_drawing t_upload t_crop t_home t_printphone t_browserprint t_site t_site_sheets t_site_perf t_building t_v4 t_v4_site t_v4_demos t_v4_walls t_v5 t_v6_site t_v6_urban t_v6_design t_v6_import t_v6_sheets t_v6_theme t_v61_doors t_v61_roofs t_v61_measure t_v61_measure3d t_v61_measure_site t_v61_spa t_v61_render t_v61_live t_v61_designs t_v61_light t_v61_tiles t_v61_stairs t_v61_walk t_v61_around t_v61_yard t_v61_street t_v61_town t_v61_dress t_v61_memory t_v61_scenery t_v61_pictures t_v61_lamps t_v61_film t_v61_film_site t_v61_photo t_v61_photo_make t_v61_photo_site t_v61_photo_back t_v61_lesson t_v61_access; do
  out=$(node $t.cjs 2>&1) || fail=1
  echo "== $t: $(echo "$out" | grep -c '^PASS') passed, $(echo "$out" | grep -c '^FAIL') failed"
  echo "$out" | grep -E '^FAIL|Error' | head -5
done
out=$(node t_print.cjs 2>&1) || fail=1
echo "== t_print: $(echo "$out" | grep -c '^PASS') passed, $(echo "$out" | grep -c '^FAIL') failed"
python3 measure_ruler.py .output/out/cube.png 300
exit $fail
