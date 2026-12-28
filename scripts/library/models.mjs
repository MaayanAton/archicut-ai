// The detailed models of the library (6.1): where each one comes from, which item of the catalogue it is a design of,
// its Hebrew name and the materials it is made of. cook.mjs turns this list into public/library/models, the thumbnails
// and src/library/designs.json.
//
// Sources: ABO = Amazon Berkeley Objects (CC BY 4.0, https://amazon-berkeley-objects.s3.amazonaws.com/), by product id.
//          PH  = Poly Haven (CC0), as packed in the npm package fitout-assets 1.2.0, by file name.
//
// m(id, source, kinds, label, slots, options)
//   slots: [family, label] in order. Families: fabric, leather, wood, metal, stone, glass, ceramic, plastic, rattan,
//          bedding, mirror, glow (lights up with the lamp), leaf, art, concrete, wire.
//   options: k = looks to tell apart (default: number of slots), merge = slot of each look, tris = triangles in full,
//            tex = px of the pictures, size = real size in mm when the source has another scale, rot = quarter turns,
//            by = 'tri' (a part has several materials) or 'mat' (as in the file: names = what each slot's
//            material is called), wl/wr/wm = weight of brightness,
//            roughness and metal when looks are told apart, bulbs = where the bulbs of a lamp without a shining part
//            are (parts of the width, the depth and the height; default: in the middle of its shade), st = styles, side = it has a left and a right version, flat = a rug (one picture from above).

const F = 'fabric', L = 'leather', W = 'wood', M = 'metal', S = 'stone', G = 'glass', C = 'ceramic', P = 'plastic', R = 'rattan', B = 'bedding', X = 'mirror', O = 'glow', A = 'art', K = 'concrete', V = 'leaf';
const up = 'ריפוד', legs = 'רגליים', frame = 'מסגרת', body = 'גוף', top = 'משטח', shade = 'אהיל', base = 'בסיס', handles = 'ידיות', bedding = 'מזרן ומצעים', mirror = 'מראה';
export const MODELS = [];
const m = (id, src, kinds, label, slots, o = {}) => MODELS.push({ id, src, kinds: kinds.split(' '), label, slots, ...o });

// ---- sofas
m('sofa-loft', 'B07B4MDGDF', 'sofa-3', 'ספה לופט, רגלי מתכת', [[F, up], [M, legs]], { st: 'modern minimal' });
m('sofa-nordic', 'B082QCW3NJ', 'sofa-3', 'ספה נורדית על בסיס עץ', [[F, up], [W, legs]], { st: 'scandi modern' });
m('sofa-round', 'B07K94M78Y', 'sofa-3', 'ספה מעוגלת בהירה', [[F, up], [M, legs]], { st: 'minimal modern' });
m('sofa-cognac', 'B07QJXW4VD', 'sofa-3', 'ספת עור קוניאק', [[L, up], [W, legs]], { st: 'mid industrial' });
m('sofa-velvet', 'B07VLFWG25', 'sofa-3', 'ספת קטיפה עם כפתורים', [[F, up], [W, legs]], { st: 'mid glam' });
m('sofa-rolled', 'B07DVVC3FS', 'sofa-3', 'ספה קלאסית, ידיות מעוגלות', [[F, up], [W, legs]], { st: 'classic country', tris: 9000 });
m('sofa-chester', 'B072Q1BNCD', 'sofa-3', 'ספת צ׳סטרפילד', [[F, up], [W, legs]], { st: 'classic', tris: 10000 });
m('sofa-leather', 'B072635QWD', 'sofa-3', 'ספת עור רחבה', [[L, up], [W, legs]], { st: 'industrial country' });
m('sofa-bed', 'B07R3CYRX5', 'sofa-3', 'ספה שנפתחת למיטה', [[F, up], [W, legs]], { st: 'scandi' });
m('sofa2-navy', 'B07B4MF2NL', 'sofa-2', 'דו־מושבית קטיפה', [[F, up], [M, legs]], { st: 'modern glam' });
m('sofa2-retro', 'B07QHYF1M2', 'sofa-2', 'דו־מושבית רטרו עם כריות', [[F, up], [W, legs]], { st: 'mid scandi' });
m('sofa2-chester', 'B07MJJWXFG', 'sofa-2', 'צ׳סטרפילד דו־מושבית', [[F, up], [W, legs]], { st: 'classic industrial', tris: 9000 });
m('sofa-chaise', 'B07L8T38ND', 'sofa-corner', 'ספה עם שזלונג, רגלי עץ', [[F, up], [W, legs]], { st: 'scandi modern', side: true, tris: 9000 });
m('sofa-chaise-long', 'B07B4D88DY', 'sofa-corner', 'ספה ארוכה עם שזלונג', [[F, up], [M, legs]], { st: 'modern', side: true, tris: 8000 });
m('chaise-tufted', 'B07MFXP3X9', 'chaise', 'שזלונג עם כפתורים', [[F, up], [W, legs]], { st: 'classic glam', side: true });
// ---- armchairs
m('arm-wood', 'B071J7Q9X4', 'armchair-modern armchair', 'כורסה עם מסגרת עץ', [[F, up], [W, frame]], { st: 'scandi mid' });
m('arm-sling', 'B071J7Q9WN', 'armchair-modern armchair', 'כורסת עור ומתכת', [[L, up], [M, frame]], { st: 'industrial modern' });
m('arm-gold', 'B075X4JB1L', 'armchair-modern armchair', 'כורסת קטיפה, מסגרת זהב', [[F, up], [M, frame]], { st: 'glam modern' });
m('arm-velvet', 'B075X2WN36', 'armchair armchair-modern', 'כורסת קטיפה עגולה', [[F, up], [W, legs]], { st: 'mid glam' });
m('arm-club', 'B07J2W39LG', 'armchair', 'כורסת עור קלאב', [[L, up], [W, legs]], { st: 'industrial classic' });
m('arm-recliner', 'B07QBMQG49', 'armchair', 'כורסת טלוויזיה נפתחת', [[L, up]], { st: 'classic' });
m('arm-wing', 'B07DBB77DV', 'armchair-classic armchair', 'כורסת אוזניים', [[F, up], [W, legs]], { st: 'classic country' });
m('arm-wing-modern', 'B07VQSXQPW', 'armchair-classic armchair-modern', 'כורסת כנפיים מודרנית', [[F, up], [M, legs]], { st: 'modern scandi' });
m('arm-antique', 'chair.arm-classic', 'armchair-classic', 'כורסה עתיקה מגולפת', [[F, up], [W, frame]], { st: 'classic', by: 'tri', rot: 2 });
m('arm-barrel', 'B07J2VY555', 'armchair-swivel armchair', 'כורסת חבית מסתובבת', [[F, up], [P, base]], { st: 'modern minimal' });
m('arm-lounge', 'B07QJXK4CD', 'armchair-swivel', 'כורסת מנוחה מעור', [[L, up], [M, base]], { st: 'modern industrial' });
// ---- poufs and benches
m('pouf-round', 'B07DBDZ3XV', 'ottoman', 'פוף עגול עם אחסון', [[F, up]], { st: 'classic scandi' });
m('pouf-tufted', 'B07B4FZXL1', 'ottoman', 'פוף קטיפה גדול', [[F, up]], { st: 'glam classic', tris: 7000 });
m('pouf-leather', 'B07J2VY53W', 'ottoman', 'פוף עור מרובע', [[L, up]], { st: 'industrial modern' });
m('bench-gold', 'B075QDV39B', 'bed-bench', 'ספסל עם מסגרת זהב', [[F, up], [M, frame]], { st: 'glam', tris: 5000 });
m('bench-mid', 'B07QJ1X2J4', 'bed-bench', 'ספסל עם רגלי עץ', [[F, up], [W, legs]], { st: 'mid scandi' });
m('bench-hall', 'B07DBB1S8N', 'bed-bench', 'ספסל אחסון לכניסה', [[W, body], [F, up]], { st: 'classic country' });
// ---- coffee and side tables
m('coffee-oak', 'B07K7LVGHH', 'coffee-table', 'שולחן סלון מעץ מלא', [[W, top]], { k: 1, st: 'country scandi' });
m('coffee-steel', 'B07DBFFFYZ', 'coffee-table', 'שולחן סלון, עץ ומתכת', [[W, top], [M, frame]], { st: 'industrial' });
m('coffee-glass', 'B07DBDMN5F', 'coffee-table', 'שולחן סלון, זכוכית ופליז', [[G, top], [M, frame]], { st: 'glam modern' });
m('coffee-marble', 'B07QNWMF2M', 'coffee-round', 'שולחן שיש עגול, רגלי זהב', [[S, top], [M, legs]], { st: 'glam modern' });
m('coffee-drum', 'B075Z8WD59', 'coffee-round', 'שולחן תוף, עץ ופליז', [[W, top], [M, body]], { st: 'boho industrial' });
m('coffee-duo', 'B072ZK885D', 'coffee-oval', 'זוג שולחנות אובליים', [[W, top]], { k: 1, st: 'scandi mid' });
m('coffee-planks', 'B07VB3QWF6', 'coffee-square', 'שולחן סלון מקרשים', [[W, top], [M, frame]], { st: 'industrial' });
m('coffee-hex', 'B07HSMYP14', 'coffee-square', 'שולחן סלון משושה', [[W, body]], { k: 1, st: 'boho industrial' });
m('side-tripod', 'B072ZLCB3M', 'side-table nightstand', 'שולחן צד, עץ ומתכת', [[W, top], [M, legs]], { st: 'industrial modern' });
m('side-cage', 'B074KN35MV', 'side-table', 'שולחן צד, כלוב מתכת', [[M, frame], [G, top]], { st: 'glam boho', tris: 3000 });
m('side-tray', 'B07W5648MH', 'side-table', 'שולחן צד, שני מגשים', [[W, top], [M, frame]], { st: 'mid glam' });
m('side-ceramic', 'B07MF1SRH5', 'side-table', 'שרפרף קרמיקה', [[C, body]], { k: 1, st: 'boho classic' });
// ---- storage
m('tv-slats', 'B07HSKW3D6', 'tv-unit', 'מזנון נמוך כהה', [[W, body]], { k: 1, st: 'modern industrial' });
m('tv-nordic', 'B07VHNMRY8', 'tv-unit', 'מזנון נורדי, דלתות לבנות', [[W, body], [W, 'דלתות'], [M, legs]], { st: 'scandi minimal' });
m('tv-herring', 'B07QB8DQ45', 'tv-unit sideboard', 'מזנון עם דוגמת אדרה', [[W, body], [W, 'פנים'], [M, legs]], { st: 'boho modern' });
m('sideboard-woven', 'B075Z8628K', 'sideboard', 'קונסולה עם חזית קלועה', [[W, body]], { k: 1, st: 'boho mid', tris: 5000 });
m('sideboard-mid', 'B07B79WSKT', 'sideboard', 'קונסולת אגוז', [[W, body], [M, handles]], { st: 'mid classic', tris: 5000 });
m('sideboard-white', 'B07B7DMPX7', 'sideboard tv-unit', 'קונסולה לבנה, חזית עץ', [[W, body], [W, 'חזיתות'], [M, handles]], { st: 'glam modern' });
m('book-steel', 'B07HSGCNVB', 'bookcase', 'ספרייה, עץ ומתכת', [[W, 'מדפים'], [M, frame]], { k: 3, merge: [0, 0, 1], st: 'industrial' });
m('book-ladder', 'B07HSCJZQM', 'bookcase', 'מדף סולם', [[W, 'מדפים'], [M, frame]], { st: 'industrial modern' });
m('book-dark', 'B07HSMYNYJ', 'bookcase', 'ספרייה כהה עם מגירות', [[W, body]], { k: 1, st: 'modern', tris: 4000 });
m('book-oak', 'B07JGY5LNV', 'bookcase', 'ספריית אלון', [[W, body]], { k: 1, st: 'country scandi' });
m('book-cubes', 'shelf.display-oak', 'bookcase', 'כוננית תאים', [[W, body]], { k: 1, st: 'scandi' });
m('book-wide', 'shelf.steel-modern', 'bookcase', 'ספרייה רחבה, עץ ומתכת', [[W, 'מדפים'], [M, frame]], { st: 'industrial modern', tris: 5000 });
m('shelf-round', 'B07HSGPG2D', 'wall-shelving', 'מדף קיר עגול', [[M, frame], [W, 'מדפים']], { st: 'industrial boho', tris: 4000 });
m('dresser-duo', 'B075X2PC3L', 'dresser', 'שידה בשני גוונים', [[W, 'מגירות'], [W, body], [M, handles]], { st: 'mid modern' });
m('dresser-white', 'B07HSL4TS1', 'dresser', 'שידה לבנה עם תבליט', [[W, body], [W, legs], [M, handles]], { st: 'glam scandi', tris: 5000 });
m('dresser-tall', 'B071SHBTM5', 'dresser', 'שידה גבוהה', [[W, body], [M, handles]], { st: 'classic modern' });
m('night-white', 'B07HSH4ZR2', 'nightstand', 'שידת לילה לבנה עם תבליט', [[W, body], [W, legs], [M, handles]], { st: 'glam scandi', tris: 4000 });
m('night-mid', 'B07HSH22K8', 'nightstand', 'שידת לילה מאגוז', [[W, body]], { k: 1, st: 'mid' });
m('night-nordic', 'B07VDD47GT', 'nightstand', 'שידת לילה נורדית', [[W, body], [W, 'פנים'], [M, legs]], { st: 'scandi modern', tris: 3000 });
m('robe-white', 'B07GFFPKFV', 'wardrobe', 'ארון לבן עם מגירות', [[W, body], [M, handles]], { st: 'minimal scandi' });
m('robe-mirror', 'B07H8JN9QF', 'wardrobe', 'ארון עם דלתות מראה', [[W, body], [X, mirror]], { st: 'modern scandi' });
// ---- beds
m('bed-wing', 'B075QDMWTP', 'bed-king bed-double bed-queen', 'מיטה מרופדת עם ראש גבוה', [[F, up], [B, bedding], [W, base]], { st: 'classic modern', tris: 8000, wl: 1.5, k: 4, merge: [0, 1, 2, 0] });
m('bed-low', 'B075QFCHM9', 'bed-double bed-king bed-queen', 'מיטה נמוכה מרופדת', [[B, bedding], [F, up], [W, legs]], { st: 'minimal modern', tris: 7000, wl: 4, k: 6, merge: [0, 1, 1, 2, 2, 2] });
m('bed-walnut', 'B075X2LMTC', 'bed-double bed-queen', 'מיטת אגוז עם ראש מרופד', [[B, bedding], [W, frame], [F, 'ראש המיטה']], { st: 'mid', tris: 6000, wl: 1.5, k: 4, merge: [0, 1, 2, 1] });
m('bed-tufted', 'B075QG3JWL', 'bed-double bed-queen bed-king', 'מיטה מרופדת כהה', [[F, up], [B, bedding], [W, base]], { st: 'modern', tris: 8000, wl: 1.5, scale: 1.25 });
m('bed-velvet', 'B075QGD5HS', 'bed-king bed-double bed-queen', 'מיטת קטיפה מעוגלת', [[B, bedding], [F, up], [W, legs]], { st: 'glam', tris: 9000, wl: 1.5 });
m('bed-metal', 'B07B4Z7MP3', 'bed-king bed-double bed-queen', 'מיטת מתכת', [[B, bedding], [M, frame]], { st: 'industrial country', tris: 8000, wl: 1.5 });
m('bed-oak', 'B07HSL882C', 'bed-king bed-double bed-queen', 'מיטת אלון נמוכה', [[W, frame], [B, bedding]], { st: 'scandi', tris: 7000, wl: 1.5 });
m('bed-country', 'B0725Z2499', 'bed-king bed-double bed-queen', 'מיטת עץ כפרית', [[W, frame], [B, bedding]], { st: 'country', tris: 7000, wl: 1.5, scale: 0.875 });
m('bed-single-white', 'B07H8V7MQS', 'bed-single bed-kids', 'מיטת יחיד בהירה', [[W, frame], [B, bedding]], { st: 'scandi minimal' });
m('bed-kids-round', 'B0718WYQ8D', 'bed-kids bed-single', 'מיטת ילדים צבעונית', [[B, bedding], [W, frame], [M, legs]], { st: 'kids', tris: 5000, wl: 1.5 });
m('bed-bunk-house', 'B07RGR6XYT', 'bed-bunk', 'מיטת קומתיים מעץ', [[B, bedding], [W, frame]], { st: 'kids', tris: 7000, wl: 1.5, rot: 1 });
// ---- work
m('desk-scandi', 'B075ZBVZST', 'desk work-desk vanity', 'שולחן כתיבה מאגוז', [[W, body]], { k: 1, st: 'scandi mid' });
m('desk-shelf', 'B07HSCRFTN', 'desk work-desk', 'שולחן כתיבה עם תאים', [[W, top], [M, legs]], { st: 'industrial scandi' });
m('desk-oak', 'B07QF9Y6Z9', 'desk', 'שולחן כתיבה עם מגירות', [[W, body]], { k: 1, st: 'scandi mid' });
m('desk-loft', 'B07TKY3L6X', 'work-desk desk-computer desk', 'שולחן עבודה לופט', [[W, body], [M, legs]], { k: 3, merge: [0, 0, 1], st: 'industrial' });
m('office-cognac', 'B084T7GSXM', 'office-chair', 'כיסא משרדי מעור', [[L, up], [M, base]], { st: 'modern industrial' });
m('office-soft', 'B07QF9Y248', 'office-chair', 'כיסא עבודה מרופד', [[F, up], [M, base]], { k: 3, merge: [0, 1, 1], st: 'modern scandi' });
m('office-velvet', 'B082BL4G1J', 'office-chair', 'כיסא קטיפה, בסיס זהב', [[F, up], [M, base]], { st: 'glam' });
m('office-mesh', 'B00IIFW2L4', 'office-chair', 'כיסא רשת עם ידיות', [[P, body], [F, 'גב רשת']], { st: 'minimal', tris: 7000 });
m('office-boss', 'B07RZTRBVQ', 'office-chair', 'כיסא מנהלים', [[L, up], [M, base]], { k: 3, merge: [0, 1, 1], st: 'classic', tris: 9000 });
// ---- dining
m('dine-walnut', 'B07B86VTX4', 'dining-table', 'שולחן אוכל מאגוז', [[W, top]], { k: 1, st: 'mid' });
m('dine-slab', 'B07B7BJK89', 'dining-table', 'שולחן אוכל מעץ מלא', [[W, top]], { k: 1, st: 'country boho' });
m('dine-steel', 'B075YP4WYT', 'dining-table', 'שולחן אוכל, רגלי מתכת', [[W, top], [M, legs]], { st: 'industrial modern' });
m('dine-concrete', 'B07H8SSY2P', 'dining-table work-desk', 'שולחן אוכל אפור, רגלי מתכת', [[W, top], [M, legs]], { st: 'industrial minimal' });
m('dine-chevron', 'B07QGWMTDY', 'dining-table', 'שולחן אוכל עם דוגמת אדרה', [[W, top], [M, legs]], { st: 'scandi modern' });
m('dine-round-oak', 'B07B82WF6G', 'dining-round', 'שולחן עגול, רגליים מוצלבות', [[W, top]], { k: 1, st: 'scandi', size: [1200, 1200, 750] });
m('dine-round-mid', 'B07B78LZQC', 'dining-round', 'שולחן אוכל עגול מאגוז', [[W, top]], { k: 1, st: 'mid', tris: 4000 });
m('dine-round-steel', 'B07HSBJDQP', 'dining-round', 'שולחן עגול, עץ ומתכת', [[W, top], [M, legs]], { st: 'industrial' });
m('chair-shell', 'B07QVSSY5P', 'dining-chair chair', 'כיסא קליפה לבן', [[P, 'מושב'], [W, legs], [M, 'חיזוקים']], { st: 'scandi minimal' });
m('chair-oak', 'B07B83KVGK', 'dining-chair chair', 'כיסא אלון', [[W, body]], { k: 1, st: 'scandi' });
m('chair-ply', 'B07B78M4C4', 'dining-chair chair', 'כיסא עץ מעוצב', [[W, body]], { k: 1, st: 'mid' });
m('chair-cross', 'B07MBFDL34', 'dining-chair chair', 'כיסא כפרי עם גב מוצלב', [[W, body]], { k: 1, st: 'country' });
m('chair-cane', 'B084RZVHD2', 'dining-chair chair', 'כיסא עם גב קש', [[W, frame], [R, 'קליעה']], { st: 'boho', tris: 7000 });
m('chair-velvet', 'B07HSBRXD4', 'dining-chair-uph dining-chair', 'כיסא קטיפה, רגלי זהב', [[F, up], [M, legs]], { st: 'glam' });
m('chair-wingless', 'B07QFRSJFK', 'dining-chair-uph dining-chair', 'כיסא מרופד עם ידיות', [[F, up], [W, legs]], { st: 'modern classic' });
m('chair-soft', 'B07QJ23JZG', 'dining-chair-uph dining-chair', 'כיסא מרופד עגול', [[F, up], [W, legs]], { st: 'modern minimal' });
m('chair-sled', 'B08568W87M', 'dining-chair-uph dining-chair', 'כיסא עור, רגלי מזחלת', [[L, up], [M, legs]], { st: 'industrial' });
m('stool-steel', 'B075YPTF1L', 'bar-stool', 'כיסא בר, עץ ומתכת', [[M, legs], [W, 'מושב']], { st: 'industrial' });
m('stool-oak', 'B07HSHXVZX', 'bar-stool', 'כיסא בר מעץ', [[W, body]], { k: 1, st: 'scandi country' });
m('stool-shell', 'B07QTD914N', 'bar-stool', 'כיסא בר קליפה לבן', [[P, 'מושב'], [W, legs], [M, 'חיזוקים']], { st: 'scandi minimal', tris: 4500 });
m('stool-soft', 'B07TZRJSQG', 'bar-stool', 'כיסא בר מרופד', [[F, up], [W, legs], [M, 'טבעת']], { st: 'modern glam' });
m('stool-chrome', 'B07DM6YVJH', 'bar-stool', 'כיסא בר מתכוונן', [[M, base], [L, 'מושב']], { st: 'modern' });
// ---- lamps
m('floor-arc', 'B0742F79TS', 'lamp-floor', 'מנורת קשת', [[O, shade], [M, base]], { st: 'modern' });
m('floor-tripod', 'B0742DJS8J', 'lamp-floor', 'מנורת חצובה', [[O, shade], [M, legs]], { st: 'modern minimal' });
m('floor-wood', 'B07B51FDV8', 'lamp-floor', 'מנורת חצובה מעץ', [[O, shade], [W, legs]], { k: 3, merge: [0, 1, 1], st: 'scandi industrial', tris: 5000 });
m('floor-globe', 'B07DTLF7DN', 'lamp-floor', 'מנורה עומדת עם כדור', [[M, base], [O, 'כדור']], { st: 'glam modern' });
m('floor-trio', 'B073P3HHFV', 'lamp-floor', 'מנורה עומדת, שלושה ראשים', [[M, 'ראשים'], [M, base]], { k: 3, merge: [0, 1, 0], st: 'mid', tris: 4000, bulbs: [] });
m('table-globe', 'B07DTFBDTL', 'lamp-table', 'מנורת שולחן עם כדור', [[O, 'כדור'], [M, base]], { st: 'glam modern' });
m('table-ceramic', 'B075X2Y3Q9', 'lamp-table', 'מנורת שולחן מקרמיקה', [[O, shade], [C, base], [M, 'טבעת']], { wr: 90, st: 'classic modern' });
m('table-carved', 'B07QJL73XD', 'lamp-table', 'מנורת שולחן מגולפת', [[O, shade], [C, base]], { st: 'boho country' });
m('table-brass', 'B0742DNBGB', 'lamp-table', 'מנורת קריאה, פליז ושיש', [[S, base], [M, 'ראש']], { k: 3, merge: [0, 1, 1], st: 'glam mid', bulbs: [[0, -0.29, 0.745]] });
m('pend-dome', 'B082JH9VVL', 'pendant', 'כיפה שחורה', [[M, shade], [M, 'כבל']], { st: 'industrial', tris: 4500 });
m('pend-concrete', 'B07374QGD7', 'pendant', 'פעמון בטון', [[K, shade], [M, 'כבל']], { k: 3, merge: [0, 1, 1], st: 'industrial minimal' });
m('pend-copper', 'B07374M9ZW', 'pendant', 'אהיל נחושת', [[M, shade], [M, 'כבל']], { k: 3, merge: [0, 0, 1], st: 'industrial glam' });
m('pend-glass', 'B07374K539', 'pendant', 'אהיל זכוכית', [[G, shade], [M, 'כבל']], { st: 'modern' });
m('pend-drum', 'B08B8TV5PR', 'pendant', 'אהיל תוף מבד', [[O, shade], [M, 'כבל']], { k: 3, merge: [0, 0, 1], st: 'classic scandi' });
m('pend-rattan', 'B082JH9VVD', 'pendant', 'כדור קלוע', [[R, shade], [M, 'כבל']], { st: 'boho', tris: 8000, sloppy: true, err: 10, bulbs: [[0, 0, 0.114]] });
m('pend-opal', 'light.pendant-modern', 'pendant', 'כדור אופל', [[O, 'כדור'], [M, base]], { st: 'mid glam' });
m('island-trio', 'B07374QGD8', 'island-pendants', 'שלישיית מנורות זכוכית', [[G, shade], [M, frame]], { st: 'industrial modern', hang: [0.3, 0.97], bulbs: [[-0.385, 0, 0.108], [0, 0, 0.108], [0.385, 0, 0.108]] });
m('chand-sputnik', 'B07B4SC6SS', 'chandelier', 'נברשת קרניים', [[O, 'נורות'], [M, frame]], { st: 'mid glam', tris: 5000 });
m('chand-globes', 'B07HKFRTVC', 'chandelier ceiling-flush', 'נברשת כדורים', [[O, 'כדורים'], [M, frame]], { st: 'modern mid', tris: 5000 });
m('chand-drum', 'B07374K537', 'chandelier pendant', 'נברשת עם אהיל בד', [[O, shade], [M, frame]], { st: 'classic', tris: 4000 });
m('ceil-dome', 'B082DPXR2Z', 'ceiling-flush', 'כיפת תקרה שחורה', [[M, shade], [M, base]], { k: 3, merge: [0, 1, 1], st: 'industrial' });
m('wall-capsule', 'B075HR1XB1', 'sconce', 'מנורת קיר קפסולה', [[M, base], [O, shade], [W, 'עץ']], { st: 'mid modern' });
m('wall-globe', 'B07QC76NM2', 'sconce', 'מנורת קיר עם כדור', [[O, 'כדור'], [M, base]], { st: 'modern' });
m('wall-trio', 'B07QD5RGPB', 'sconce', 'שלישיית כדורים למראה', [[M, base], [O, 'כדורים']], { st: 'modern' });
m('wall-lantern', 'B082JHBD9S', 'sconce', 'פנס חוץ לקיר', [[M, body], [O, 'זכוכית']], { st: 'country industrial', tris: 4000 });
// ---- mirrors, clocks, pictures
m('mirror-half', 'B084HV6KDV', 'mirror-round mirror-deco', 'מראה עגולה עם קשת', [[M, frame], [X, mirror]], { st: 'modern industrial' });
m('mirror-pill', 'B07B92C9WT', 'mirror mirror-round mirror-deco', 'מראה אובלית', [[M, frame], [X, mirror]], { st: 'minimal modern' });
m('mirror-shelf', 'B073WHKXD4', 'mirror mirror-deco', 'מראת קשת עם מדף', [[M, frame], [X, mirror]], { st: 'industrial' });
m('mirror-window', 'B084DQ6BV4', 'mirror-deco', 'מראת חלון מזהב', [[X, mirror], [M, frame]], { st: 'glam boho', scale: 1.6 });
m('mirror-octagon', 'B073WGQBPV', 'mirror-deco mirror', 'מראה מתומנת מזהב', [[M, frame], [X, mirror]], { st: 'glam' });
m('mirror-tall', 'B0718ZKL8B', 'mirror-standing', 'מראה גבוהה עם מסגרת עץ', [[W, frame], [X, mirror]], { st: 'scandi country', by: 'tri' });
m('clock-black', 'B07B8PXMRT', 'wall-clock', 'שעון שחור עם ספרות זהב', [[W, 'לוח'], [M, 'ספרות']], { st: 'modern glam' });
m('art-landscape', 'art.frame-landscape', 'wall-art', 'ציור נוף ממוסגר', [[A, 'תמונה'], [W, frame], [G, 'זכוכית']], { by: 'mat', rot: 2, st: 'classic', names: ['artwork', '^(?!.*glass)', 'glass'] });
m('art-portrait', 'art.frame-portrait', 'wall-art poster', 'ציור לגובה ממוסגר', [[A, 'תמונה'], [W, frame], [G, 'זכוכית']], { by: 'mat', rot: 2, st: 'classic', names: ['artwork', '^(?!.*glass)', 'glass'] });
m('art-oval', 'art.frame-small', 'wall-art', 'ציור במסגרת אובלית', [[A, 'תמונה'], [W, frame], [G, 'זכוכית']], { by: 'mat', rot: 2, st: 'classic', names: ['artwork', '^(?!.*glass)', 'glass'] });
// ---- decor
m('vase-relief', 'B075HR4ZDB', 'vase', 'אגרטל עם תבליט', [[C, body]], { k: 1, st: 'boho' });
m('vase-drip', 'B078JJDPR2', 'vase', 'אגרטל טורקיז', [[C, body]], { k: 1, st: 'boho mid' });
m('vase-stone', 'B07B8TGC9Z', 'vase', 'אגרטל אבן וזהב', [[S, body]], { k: 1, st: 'glam' });
m('vase-duo', 'B07QHL8W81', 'vase', 'זוג אגרטלים', [[C, 'אגרטל 1'], [C, 'אגרטל 2']], { st: 'minimal scandi' });
m('vase-trio', 'B0831PPZY6', 'vase sculpture-table', 'שלישיית אגרטלים שחורים', [[C, body]], { k: 1, st: 'modern minimal' });
m('vase-brass', 'decor.vase-brass', 'vase sculpture-floor', 'אגרטל פליז גבוה', [[M, body]], { k: 1, st: 'classic' });
m('vase-white', 'decor.vase-ceramic', 'vase', 'אגרטל לבן מחרסינה', [[C, body]], { k: 1, st: 'minimal' });
m('cushion-blue', 'B074VLRNLC', 'cushions', 'כרית נוי', [[F, 'בד']], { k: 1, st: 'modern', tris: 2500 });
m('cushion-check', 'B07BMTNH31', 'cushions', 'כרית משבצות', [[F, 'בד']], { k: 1, st: 'country', tris: 2500 });
m('basket-trio', 'B07HSMVFKY', 'basket laundry-basket', 'שלישיית סלים קלועים', [[R, body]], { k: 1, st: 'boho', tris: 6000 });
m('lantern-duo', 'B07HSPJ11F', 'candles', 'זוג עששיות', [[C, body]], { k: 1, st: 'boho', tris: 8000 });
m('books-set', 'decor.books', 'books', 'סדרת ספרים', [[P, 'כריכות'], [P, 'דפים']], { by: 'mat', rot: 2, st: 'classic', tris: 3000, sloppy: true, names: ['cover', 'paper'] });
m('bowl-tray', 'B07B8NV9TK', 'bowl', 'מגש עגול', [[P, 'מגש'], [M, frame]], { st: 'glam' });
m('jar-ceramic', 'B07MF1NJ7Q', 'bowl', 'צנצנת קרמיקה', [[C, body], [W, 'מכסה']], { st: 'country' });
m('cart-bar', 'B075YP3BCY', 'side-table', 'עגלת בר', [[W, 'מגשים'], [M, frame]], { k: 3, merge: [0, 1, 1], st: 'industrial', tris: 5000 });
m('ladder-throw', 'B07HSGP5PS', 'coat-rack towel-rail', 'סולם נוי למגבות ושמיכות', [[W, frame], [M, 'שלבים']], { st: 'scandi boho', tris: 2500 });
// ---- plants and pots
m('plant-caladium', 'plant.floor-02', 'plant plant-small', 'צמח עלים בעציץ חרס', [[C, 'עציץ'], [V, 'עלים']], { by: 'mat', st: 'boho', tris: 10000, names: ['pot$', 'leaves'] });
m('plant-ivy', 'plant.floor-tall', 'plant plant-large', 'צמח גבוה בעציץ חרס', [[C, 'עציץ'], [V, 'עלים']], { by: 'mat', st: 'classic', tris: 11000, names: ['pot$', 'leaves'] });
m('plant-aloe', 'plant.table', 'plant-small', 'סוקולנט בעציץ לבן', [[C, 'עציץ'], [P, 'צמח']], { st: 'minimal', tris: 4000 });
m('pot-terrazzo', 'B0831PZJ8X', 'planter', 'כלי טרצו על רגלי עץ', [[C, 'כלי'], [W, legs]], { st: 'boho scandi' });
m('pot-white', 'B0842H2F7C', 'planter', 'כלי לבן על מעמד מתכת', [[C, 'כלי'], [M, legs]], { st: 'modern minimal' });
m('pot-gold', 'B07HSJKY8H', 'planter', 'כלי בטון על מעמד זהב', [[K, 'כלי'], [M, legs]], { st: 'glam boho' });
m('pot-green', 'B07QHKV3ZP', 'planter', 'כלי קרמיקה ירוק', [[C, 'כלי']], { k: 1, st: 'country' });
m('pot-duo', 'B07HSGGNF6', 'planter', 'זוג כלים על רגלי מתכת', [[C, 'כלי'], [M, legs]], { st: 'industrial', tris: 3500 });
// ---- outdoors
m('garden-corner', 'B07ZTPL42H', 'garden-corner', 'פינת ישיבה לגינה', [[F, 'כריות'], [M, frame]], { st: 'modern', side: true, tris: 9000 });
m('garden-sofa-steel', 'B082VGM164', 'garden-sofa', 'ספת גן, מסגרת מתכת', [[F, 'כריות'], [M, frame]], { st: 'classic modern', tris: 9000, sloppy: true });
m('garden-chair-steel', 'B082VFZD5K', 'garden-armchair', 'כיסא גן, גב מוצלב', [[M, frame], [F, 'כריות']], { st: 'classic modern', tris: 6000 });
m('garden-table-steel', 'B082VSXML3', 'garden-table', 'שולחן גן ממתכת', [[M, body]], { k: 1, st: 'modern', tris: 3000 });
m('lounger-wicker', 'B07YNFQCWM', 'sun-lounger', 'מיטת שיזוף קלועה', [[R, body]], { k: 1, st: 'modern', tris: 6000 });
m('fire-table', 'B082VGJ58Z', 'fire-table', 'שולחן אש לגינה', [[S, 'משטח ומסגרת'], [M, body]], { st: 'modern', tris: 6000 });
m('bistro-set', 'outdoor.table-set', 'bistro-set', 'פינת קפה למרפסת', [[W, 'עץ'], [M, frame]], { st: 'country scandi', tris: 8000, multi: true });
m('heater-tower', 'B0753P16BL', 'patio-heater', 'תנור חימום לחוץ', [[M, body], [G, 'זכוכית']], { k: 3, merge: [0, 0, 1], st: 'modern', tris: 5000 });
m('chair-kids-elephant', 'B0814SVJ1H', 'chair-kids', 'כיסא ילדים פיל', [[P, body]], { k: 1, st: 'kids' });
m('chair-kids', 'B0814TQX2N', 'chair-kids', 'כיסא ילדים', [[P, body]], { k: 1, st: 'kids' });
// ---- more for the shelf, the bathroom and the hall
m('bowl-dune', 'B075HWDSDK', 'bowl', 'קערת נוי מקרמיקה', [[C, body]], { st: 'minimal boho' });
m('candle-stone', 'B075HR7LD2', 'candles', 'פמוט חרס כפרי', [[C, body]], { st: 'country' });
m('figure-stag', 'B07B8PXMTK', 'sculpture-table', 'פסל ראש אייל', [[C, body]], { st: 'mid modern', tris: 3500 });
m('bath-chest', 'B07S4CDHRD', 'bath-cabinet', 'ארון אמבטיה, לבן ואלון', [[W, body], [W, 'דלתות'], [W, 'פנים']], { st: 'scandi', tris: 3000 });
m('bath-tall', 'B07RMJPJM6', 'bath-cabinet', 'ארון אמבטיה גבוה לקיר', [[W, body], [W, 'דלתות']], { st: 'minimal', tris: 2500 });
m('wine-rack', 'B07HSMVFJX', 'side-table', 'מעמד יין', [[M, frame]], { st: 'country industrial', tris: 4000 });
m('vanity-trio', 'B07B4YBVN9', 'sconce', 'תאורת מראה, שלושה אהילים', [[O, shade], [M, base]], { st: 'classic modern', tris: 4000 });
m('vanity-jars', 'B07B51FDT9', 'sconce', 'תאורת מראה, צנצנות זכוכית', [[G, shade], [M, base]], { st: 'country industrial', tris: 4500, bulbs: [[-0.382, -0.08, 0.31], [0, -0.08, 0.31], [0.382, -0.08, 0.31]] });
m('mirror-wood', 'B07JM71BQC', 'mirror mirror-deco', 'מראה מלבנית, מסגרת עץ', [[W, frame], [X, mirror]], { st: 'country mid', by: 'tri' });
m('tote-trio', 'B07JLGBYYD', 'basket laundry-basket', 'שלישיית סלי בד', [[F, 'בד']], { rot: 1, st: 'country classic', tris: 6000 });
// ---- rugs: a picture from above on a thin slab
m('rug-zigzag', 'B07HSLXH4W', 'rug', 'שטיח זיגזג, שחור ולבן', [[F, 'שטיח']], { flat: true, st: 'boho modern' });
m('rug-berber', 'B07HSFBRWL', 'rug', 'שטיח ברברי, מעוינים ופרנזים', [[F, 'שטיח']], { flat: true, st: 'boho scandi' });
m('rug-tribal', 'B07HSF7N83', 'rug', 'שטיח ברברי מעוטר', [[F, 'שטיח']], { flat: true, st: 'boho' });
m('rug-tassel', 'B071777YL9', 'rug', 'שטיח צמר עם גדילים', [[F, 'שטיח']], { flat: true, st: 'boho modern' });
m('rug-geo', 'B07QD6YNB7', 'rug', 'שטיח גאומטרי חום', [[F, 'שטיח']], { flat: true, st: 'mid modern' });
m('rug-stripes', 'B07HSF5CFK', 'rug', 'שטיח פסים אפור', [[F, 'שטיח']], { flat: true, st: 'modern minimal' });
m('rug-medallion', 'B072PW7DXQ', 'rug', 'שטיח אוריינטלי צבעוני', [[F, 'שטיח']], { flat: true, st: 'boho classic' });
m('rug-faded', 'B0732HV63Q', 'rug', 'שטיח מופשט בהיר', [[F, 'שטיח']], { flat: true, st: 'modern glam' });
m('rug-chevron', 'B07B4ZXH6R', 'rug', 'שטיח שברון אפור', [[F, 'שטיח']], { flat: true, st: 'modern industrial' });
m('rug-runner', 'B0719STLL8', 'rug', 'שטיח מסדרון אוריינטלי', [[F, 'שטיח']], { flat: true, st: 'classic' });
m('rug-runner-red', 'B07B4ZR4PB', 'rug', 'שטיח מסדרון, טרקוטה', [[F, 'שטיח']], { flat: true, st: 'boho country' });
m('rug-feather', 'B07QGG5263', 'rug', 'שטיח נוצות בז׳', [[F, 'שטיח']], { flat: true, st: 'mid scandi' });
m('rug-cream', 'B0735W9DGY', 'rug', 'שטיח צמר חלק, שמנת', [[F, 'שטיח']], { flat: true, st: 'minimal scandi' });
m('rug-boho', 'B0735V7FK6', 'rug', 'שטיח בוהו, מעוינים דקים', [[F, 'שטיח']], { flat: true, st: 'boho' });
m('rug-persian', 'B071SHHZVC', 'rug', 'שטיח אוריינטלי אפור', [[F, 'שטיח']], { flat: true, st: 'classic industrial' });
m('rug-shag', 'B07TS826VC', 'rug', 'שטיח שאגי עם מעוינים', [[F, 'שטיח']], { flat: true, st: 'scandi boho' });
