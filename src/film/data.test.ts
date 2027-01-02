import { describe, expect, it } from 'vitest';
import '../site/library';
import { demoHouse } from '../building/demo';
import { migrateBuilding } from '../building/migrate';
import type { FilmData, SavedCamera } from '../building/types';
import { emptySite, migrateSite } from '../site/migrate';
import { cleanFilm } from './data';

const ids = () => { let n = 0; return () => `t${++n}`; };

describe('the film as it is kept in a project', () => {
  const film: FilmData = { stops: [{ k: 'air', stay: 2 }, { k: 'goal', id: 'r1', n: 1, stay: 4, join: 'melt' }, { k: 'cam', id: 'c1' }, { k: 'round', stay: 30 }], plan: 'own', speed: 1.5, pause: 'none', names: false, title: 'הבית של סבתא', under: 'סטודיו ב׳' };

  it('comes back exactly as it was saved, in houses and in sites', () => {
    const d = { ...demoHouse(ids()), film };
    expect(migrateBuilding(JSON.parse(JSON.stringify(d)), ids()).data.film).toEqual(film);
    expect(migrateSite(JSON.parse(JSON.stringify({ ...emptySite(), film }))).data.film).toEqual(film);
    // A project without one does not get one.
    expect('film' in migrateBuilding(JSON.parse(JSON.stringify(demoHouse(ids()))), ids()).data).toBe(false);
    expect('film' in migrateSite(JSON.parse(JSON.stringify(emptySite()))).data).toBe(false);
  });

  it('leaves out what cannot be understood', () => {
    expect(cleanFilm(null)).toBeUndefined(); expect(cleanFilm([])).toBeUndefined(); expect(cleanFilm({ speed: 'fast' })).toBeUndefined();
    expect(cleanFilm({ stops: [{ k: 'goal' }, { k: 'tunnel', id: 'x' }, null, 7, { k: 'cam', id: 'a', stay: 1e9, n: -4 }], speed: 900, pause: 'never', plan: 'full', names: 'no', title: 5 })).toEqual({ stops: [{ k: 'cam', id: 'a', stay: 60 }], speed: 4, plan: 'full' });
    expect(cleanFilm({ plan: 'own', names: false })).toEqual({ names: false });
  });

  it('keeps what the photo mode saves with a view, within sane limits', () => {
    const cam: SavedCamera = { id: 'c', name: 'סלון', pos: [1, 2, 3], target: [4, 5, 6], fov: 50, upright: true, focus: 3.2, blur: 0.4, exposure: 0.5, contrast: 0.1, warmth: -0.2, aspect: 'a4' };
    const load = (c: unknown) => migrateBuilding(JSON.parse(JSON.stringify({ ...demoHouse(ids()), cameras: [c] })), ids()).data.cameras![0];
    expect(load(cam)).toEqual(cam);
    expect(load({ ...cam, upright: 'yes', focus: 'near', blur: 99, exposure: null, aspect: 'x'.repeat(40) })).toEqual({ id: 'c', name: 'סלון', pos: [1, 2, 3], target: [4, 5, 6], fov: 50, blur: 2, contrast: 0.1, warmth: -0.2 });
    // The house without its roof, or only up to a storey; and the small picture.
    const more: SavedCamera = { ...cam, open: 'bare', upTo: 'level-1', pic: 'data:image/webp;base64,UklGRg==' };
    expect(load(more)).toEqual(more);
    expect(load({ ...more, open: 'half', upTo: 7, pic: 'https://example.com/x.png' })).toEqual(cam);
    expect(load({ ...more, upTo: 'x'.repeat(61), pic: `data:image/png;base64,${'A'.repeat(40_000)}` })).toEqual({ ...cam, open: 'bare' });
  });
});
