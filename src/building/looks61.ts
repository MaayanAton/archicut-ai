// 6.1: the furniture of each style: which detailed design every kind of item takes when a room is furnished in that style.
// Each set was put together by eye, so that shapes, woods and metals go together. The designs of a set keep the colours
// they were made in; "!" after a design means that it is dyed to the colours of the style.

import { designById, type Design } from '../library/designs';
import { designFor } from './designItem';

const SETS: Record<string, string> = {
  modern: 'sofa-3:sofa-loft sofa-2:sofa2-navy armchair-modern:arm-sling armchair:arm-sling coffee-square:coffee-planks coffee-table:coffee-steel dining-table:dine-chevron dining-chair:chair-soft '
    + 'bed-queen:bed-low bed-king:bed-low bed-double:bed-low nightstand:side-tripod tv-unit:tv-slats side-table:side-tripod wardrobe:robe-mirror dresser:dresser-tall sideboard:tv-herring '
    + 'desk:desk-shelf office-chair:office-soft bookcase:book-steel pendant:pend-glass lamp-table:table-globe lamp-floor:floor-arc mirror-deco:mirror-pill vase:vase-trio rug:rug-stripes',
  luxury: 'sofa-3:sofa-round sofa-2:sofa2-navy armchair-modern:arm-gold armchair:arm-gold armchair-swivel:arm-barrel coffee-round:coffee-marble coffee-table:coffee-glass dining-table:dine-walnut '
    + 'dining-chair-uph:chair-velvet dining-chair:chair-velvet bed-king:bed-velvet! bed-queen:bed-wing bed-double:bed-velvet! nightstand:night-white tv-unit:sideboard-white side-table:side-cage '
    + 'wardrobe:robe-mirror dresser:dresser-white sideboard:sideboard-white desk:desk-oak office-chair:office-velvet bookcase:book-dark chandelier:chand-sputnik pendant:pend-opal '
    + 'lamp-table:table-brass lamp-floor:floor-globe mirror-deco:mirror-octagon vase:vase-stone rug:rug-faded',
  minimal: 'sofa-3:sofa-loft sofa-2:sofa2-retro armchair-modern:arm-wing-modern armchair:arm-barrel coffee-oval:coffee-duo coffee-round:coffee-marble dining-round:dine-round-oak '
    + 'dining-table:dine-concrete dining-chair:chair-shell bed-queen:bed-low bed-king:bed-low bed-double:bed-low nightstand:night-white tv-unit:tv-nordic side-table:side-tray wardrobe:robe-white '
    + 'dresser:dresser-white sideboard:sideboard-white desk:desk-oak office-chair:office-mesh bookcase:book-oak pendant:pend-concrete ceiling-flush:ceil-dome lamp-table:table-ceramic '
    + 'lamp-floor:floor-tripod mirror-deco:mirror-pill vase:vase-white rug:rug-cream',
  med: 'sofa-3:sofa-rolled sofa-2:sofa2-retro armchair-modern:arm-wood armchair:arm-wood coffee-table:coffee-oak coffee-round:coffee-drum dining-table:dine-slab dining-round:dine-round-oak '
    + 'dining-chair:chair-cane bed-queen:bed-oak bed-king:bed-oak bed-double:bed-oak nightstand:night-nordic tv-unit:tv-herring side-table:side-ceramic wardrobe:robe-mirror dresser:dresser-white '
    + 'sideboard:sideboard-woven desk:desk-oak office-chair:office-soft bookcase:book-oak pendant:pend-rattan lamp-table:table-carved lamp-floor:floor-wood mirror-deco:mirror-wood vase:vase-relief '
    + 'rug:rug-feather',
  rustic: 'sofa-3:sofa-leather sofa-2:sofa2-chester armchair-classic:arm-wing armchair:arm-club coffee-table:coffee-oak coffee-square:coffee-planks dining-table:dine-slab dining-chair:chair-cross '
    + 'bed-queen:bed-metal bed-king:bed-country bed-double:bed-country nightstand:night-mid tv-unit:tv-herring side-table:wine-rack wardrobe:robe-mirror dresser:dresser-tall '
    + 'sideboard:sideboard-woven desk:desk-oak office-chair:office-cognac bookcase:book-oak pendant:pend-drum lamp-table:table-carved lamp-floor:floor-wood mirror-deco:mirror-wood vase:vase-relief '
    + 'basket:tote-trio rug:rug-persian',
  scandi: 'sofa-3:sofa-nordic sofa-2:sofa2-retro armchair-modern:arm-wood armchair:arm-wood coffee-oval:coffee-duo coffee-round:coffee-marble dining-round:dine-round-oak dining-table:dine-chevron '
    + 'dining-chair:chair-shell bed-queen:bed-oak bed-king:bed-oak bed-double:bed-oak nightstand:night-nordic tv-unit:tv-nordic side-table:side-tray wardrobe:robe-white dresser:dresser-white '
    + 'sideboard:sideboard-white desk:desk-shelf office-chair:office-soft bookcase:book-cubes pendant:pend-drum lamp-table:table-ceramic lamp-floor:floor-wood mirror-deco:mirror-half vase:vase-duo '
    + 'rug:rug-berber',
  industrial: 'sofa-3:sofa-cognac sofa-2:sofa2-chester armchair-classic:arm-wing armchair:arm-club armchair-modern:arm-sling coffee-square:coffee-planks coffee-table:coffee-steel dining-table:dine-steel '
    + 'dining-round:dine-round-steel dining-chair:chair-sled bed-queen:bed-metal bed-king:bed-metal bed-double:bed-metal nightstand:side-tripod tv-unit:tv-slats side-table:cart-bar '
    + 'wardrobe:robe-mirror dresser:dresser-duo sideboard:sideboard-mid desk:desk-loft office-chair:office-cognac bookcase:book-steel wall-shelving:shelf-round pendant:pend-dome '
    + 'lamp-table:table-brass lamp-floor:floor-trio mirror-deco:mirror-shelf vase:vase-stone rug:rug-chevron',
  classic: 'sofa-3:sofa-chester sofa-2:sofa2-chester armchair-classic:arm-antique armchair:arm-wing coffee-oval:coffee-duo coffee-round:coffee-marble dining-table:dine-walnut '
    + 'dining-chair-uph:chair-wingless dining-chair:chair-wingless bed-king:bed-wing bed-queen:bed-wing bed-double:bed-wing nightstand:night-mid tv-unit:sideboard-white side-table:side-ceramic '
    + 'wardrobe:robe-mirror dresser:dresser-tall sideboard:sideboard-mid desk:desk-scandi office-chair:office-boss bookcase:book-oak! chandelier:chand-drum pendant:pend-drum '
    + 'lamp-table:table-ceramic lamp-floor:floor-tripod mirror-deco:mirror-octagon vase:vase-brass wall-art:art-landscape rug:rug-medallion',
  boho: 'sofa-3:sofa-cognac sofa-2:sofa2-retro armchair-modern:arm-wood armchair:arm-wood coffee-round:coffee-drum coffee-square:coffee-hex dining-round:dine-round-mid dining-table:dine-slab '
    + 'dining-chair:chair-cane bed-queen:bed-walnut bed-king:bed-oak bed-double:bed-oak nightstand:night-mid tv-unit:tv-herring side-table:side-cage wardrobe:robe-mirror dresser:dresser-duo '
    + 'sideboard:sideboard-woven desk:desk-scandi office-chair:office-velvet bookcase:book-ladder wall-shelving:shelf-round pendant:pend-rattan lamp-table:table-carved lamp-floor:floor-wood '
    + 'mirror-deco:mirror-window vase:vase-drip basket:basket-trio rug:rug-boho',
  japandi: 'sofa-3:sofa-nordic! sofa-2:sofa2-retro! armchair-modern:arm-wood armchair:arm-wood coffee-oval:coffee-duo coffee-square:coffee-hex dining-table:dine-chevron dining-round:dine-round-oak '
    + 'dining-chair:chair-oak bed-queen:bed-oak bed-king:bed-low bed-double:bed-oak nightstand:side-tripod tv-unit:tv-slats side-table:side-tripod wardrobe:robe-white dresser:dresser-white '
    + 'sideboard:sideboard-woven desk:desk-oak office-chair:office-soft bookcase:book-oak pendant:pend-concrete lamp-table:table-ceramic lamp-floor:floor-wood mirror-deco:mirror-pill vase:vase-duo '
    + 'rug:rug-cream',
  natural: 'sofa-3:sofa-rolled sofa-2:sofa2-retro armchair-modern:arm-wood armchair:arm-wood coffee-table:coffee-oak coffee-round:coffee-drum dining-table:dine-slab dining-round:dine-round-oak '
    + 'dining-chair:chair-oak bed-queen:bed-oak bed-king:bed-oak bed-double:bed-oak nightstand:night-mid tv-unit:tv-nordic side-table:side-ceramic wardrobe:robe-mirror dresser:dresser-white '
    + 'sideboard:sideboard-woven desk:desk-oak office-chair:office-soft bookcase:book-oak pendant:pend-rattan lamp-table:table-carved lamp-floor:floor-wood mirror-deco:mirror-wood vase:vase-relief '
    + 'basket:basket-trio rug:rug-feather',
  warm: 'sofa-3:sofa-velvet! sofa-2:sofa2-chester! armchair-swivel:arm-lounge armchair-modern:arm-sling armchair:arm-club coffee-round:coffee-drum coffee-oval:coffee-duo dining-table:dine-walnut '
    + 'dining-round:dine-round-mid dining-chair-uph:chair-velvet! dining-chair:chair-ply bed-queen:bed-walnut bed-king:bed-wing bed-double:bed-walnut nightstand:night-mid tv-unit:tv-herring '
    + 'side-table:side-tray wardrobe:robe-mirror dresser:dresser-duo sideboard:sideboard-mid desk:desk-scandi office-chair:office-cognac bookcase:book-wide pendant:pend-copper '
    + 'lamp-table:table-brass lamp-floor:floor-trio mirror-deco:mirror-window vase:vase-drip rug:rug-persian',
  light: 'sofa-3:sofa-round sofa-2:sofa2-retro armchair-modern:arm-wing-modern armchair:arm-barrel! coffee-round:coffee-marble coffee-table:coffee-glass dining-round:dine-round-oak '
    + 'dining-table:dine-chevron dining-chair:chair-shell bed-queen:bed-low bed-king:bed-low bed-double:bed-low nightstand:night-white tv-unit:sideboard-white side-table:side-tray '
    + 'wardrobe:robe-white dresser:dresser-white sideboard:sideboard-white desk:desk-oak office-chair:office-soft bookcase:book-cubes pendant:pend-opal lamp-table:table-globe '
    + 'lamp-floor:floor-tripod mirror-deco:mirror-half vase:vase-white rug:rug-cream',
  dark: 'sofa-3:sofa-velvet sofa-2:sofa2-chester armchair-modern:arm-velvet armchair:arm-velvet coffee-oval:coffee-duo coffee-square:coffee-hex dining-table:dine-concrete '
    + 'dining-chair-uph:chair-velvet dining-chair:chair-velvet bed-king:bed-tufted bed-queen:bed-tufted bed-double:bed-tufted nightstand:side-tripod tv-unit:tv-slats side-table:side-tray '
    + 'wardrobe:robe-mirror! dresser:dresser-duo sideboard:sideboard-mid desk:desk-loft office-chair:office-velvet bookcase:book-dark chandelier:chand-sputnik pendant:pend-opal '
    + 'lamp-table:table-globe lamp-floor:floor-globe mirror-deco:mirror-octagon vase:vase-stone rug:rug-persian',
};

/** Where a style has no choice of its own for a kind, any design with one of these tags will do. */
const TAGS: Record<string, string[]> = {
  modern: ['modern'], luxury: ['glam'], minimal: ['minimal', 'modern'], med: ['boho', 'country'], rustic: ['country'], scandi: ['scandi'], industrial: ['industrial'], classic: ['classic'],
  boho: ['boho'], japandi: ['minimal', 'scandi'], natural: ['scandi', 'boho'], warm: ['mid'], light: ['scandi', 'minimal'], dark: ['glam', 'modern'],
};

export interface Look { x: Design; /** Dyed to the colours of the style; otherwise as it was made. */ dye: boolean }

const looks = new Map<string, Map<string, Look>>();
/** The set of a style, by kind of item. */
export function lookSet(style: string): Map<string, Look> {
  let m = looks.get(style);
  if (!m) {
    m = new Map();
    for (const w of (SETS[style] ?? '').split(' ')) {
      const [kind, id] = w.split(':'), x = designById(id?.replace('!', ''));
      if (x) m.set(kind, { x, dye: id.endsWith('!') });
    }
    looks.set(style, m);
  }
  return m;
}
export const LOOK_STYLES = Object.keys(SETS);

/** Items that look better in the way the app draws them than in any of their designs (an abstract painting, a full plant). */
const PLAIN = /^(wall-art|poster|plant|sculpture|mirror-round|flowers)/;

/** The design a kind of item takes in a style: from the set, or one of a similar character. */
export function lookFor(style: string, kind: string): Design | null {
  const own = lookSet(style).get(kind);
  if (own) return own.x;
  if (PLAIN.test(kind)) return null;
  for (const t of TAGS[style] ?? []) { const x = designFor(kind, { style: t }); if (x?.styles.includes(t)) return x; }
  return designFor(kind);
}
