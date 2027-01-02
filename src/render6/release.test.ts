import { BufferGeometry, Group, Mesh, MeshBasicMaterial, Scene, Texture, type EventDispatcher } from 'three';
import { describe, expect, it } from 'vitest';
import { stays, takeApart, viewOpened } from './release';

/** Listens to a thing the way a renderer does: until it is told that the thing is thrown away. */
const draw = (t: EventDispatcher<{ dispose: object }>, told: string[], name: string) => {
  const gone = () => { t.removeEventListener('dispose', gone); told.push(name); };
  t.addEventListener('dispose', gone);
};
const heard = (t: object) => ((t as { _listeners?: { dispose?: unknown[] } })._listeners?.dispose ?? []).length;

describe('a closed view is let go of', () => {
  it('by everything it has drawn, and the things stay ready for the next view', () => {
    const shared = [new MeshBasicMaterial(), new Texture(), new BufferGeometry()], told: string[] = [];
    for (let i = 0; i < 3; i++) {
      const close = viewOpened();
      shared.forEach((t) => draw(t as never, told, `view ${i}`));
      expect(shared.map(heard)).toEqual([1, 1, 1]);
      close(); close();
      expect(shared.map(heard)).toEqual([0, 0, 0]);
    }
    expect(told).toHaveLength(9);
  });

  it('only when no other view is open', () => {
    const m = new MeshBasicMaterial(), told: string[] = [];
    const big = viewOpened(); draw(m as never, told, 'view');
    const picture = viewOpened(); draw(m as never, told, 'picture');
    picture();
    expect(told).toEqual([]); expect(heard(m)).toBe(2);
    big();
    expect(told.sort()).toEqual(['picture', 'view']); expect(heard(m)).toBe(0);
  });

  it('and things that are thrown away by themselves are not told twice', () => {
    const m = new MeshBasicMaterial(), told: string[] = [], close = viewOpened();
    draw(m as never, told, 'view');
    m.dispose(); close();
    expect(told).toEqual(['view']);
  });

  it('by the groups that are kept: they stay whole and no longer know its scene', () => {
    const scene = new Scene(), house = new Group(), kept = stays(new Group()), part = new Mesh(), other = new Group();
    kept.add(part); house.add(kept, other); scene.add(house);
    takeApart(scene);
    expect(kept.parent).toBe(null); expect(other.parent).toBe(null); expect(house.parent).toBe(null);
    expect(scene.children).toEqual([]); expect(house.children).toEqual([]);
    expect(kept.children).toEqual([part]); expect(part.parent).toBe(kept);
  });
});
