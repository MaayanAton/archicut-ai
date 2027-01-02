// Joining the meshes of a model by material: the same triangles in the same places, unseen originals that can still be
// picked, and edits that only touch what changed.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Batcher } from './batch';

const red = new THREE.MeshStandardMaterial({ color: 'red' }), blue = new THREE.MeshStandardMaterial({ color: 'blue' }), glass = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.3 });
function item(id: string, x: number, mats: THREE.Material[], o: { rot?: number; mirror?: boolean; indexed?: boolean } = {}): THREE.Group {
  const g = new THREE.Group();
  mats.forEach((m, k) => { let b: THREE.BufferGeometry = new THREE.BoxGeometry(100, 200, 300); if (!o.indexed) b = b.toNonIndexed(); const mesh = new THREE.Mesh(b, m); mesh.position.z = k * 400; mesh.castShadow = mesh.receiveShadow = true; mesh.userData.id = id; g.add(mesh); });
  g.position.x = x; g.rotation.z = o.rot ?? 0; if (o.mirror) g.scale.x = -1;
  g.userData.id = id;
  return g;
}
/** Every triangle that is drawn, as sorted text (corner positions, rounded), with the direction it faces. */
function drawn(...roots: THREE.Object3D[]): string[] {
  const out: string[] = [];
  for (const r of roots) {
    r.updateMatrixWorld(true);
    r.traverseVisible((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const p = m.geometry.getAttribute('position'), n = m.geometry.getAttribute('normal'), ix = m.geometry.index, cnt = ix ? ix.count : p.count, N = new THREE.Matrix3().getNormalMatrix(m.matrixWorld);
      for (let i = 0; i < cnt; i += 3) {
        const v = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, ix ? ix.getX(i + k) : i + k).applyMatrix4(m.matrixWorld));
        const face = new THREE.Vector3().subVectors(v[1], v[0]).cross(new THREE.Vector3().subVectors(v[2], v[0]));
        if (face.lengthSq() < 1e-6) continue;
        const nn = new THREE.Vector3().fromBufferAttribute(n, ix ? ix.getX(i) : i).applyMatrix3(N).normalize();
        const turned = m.matrixWorld.determinant() < 0 ? -1 : 1;
        out.push(`${(m.material as THREE.Material).uuid.slice(0, 4)} ${v.map((q) => q.toArray().map((c) => Math.round(c) + 0).join(',')).sort().join(' ')} ${Math.sign(face.dot(nn) * turned)}`);
      }
    });
  }
  return out.sort();
}

describe('joined meshes', () => {
  it('draws the same triangles with one mesh per material, and leaves glass alone', () => {
    const content = new THREE.Group(), items = [item('a', 0, [red, blue]), item('b', 500, [red, blue], { rot: 0.7 }), item('c', 1200, [red, glass], { indexed: true }), item('d', 1900, [red, blue], { mirror: true })];
    content.add(...items);
    const before = drawn(content), b = new Batcher(content);
    b.sync();
    expect(b.pending).toBe(true);
    while (!b.work(0));
    // Red with and without an index have the same kind of data, so they are one mesh; blue is another.
    expect(b.stats).toEqual({ joined: 2, inside: 7, stale: 0 });
    expect(drawn(content, b.group)).toEqual(before);
    expect(drawn(content).length).toBe(12);
    // The depth-only copy has the same triangles (glass is not part of it).
    b.first.visible = true;
    const place = (l: string[]) => l.map((t) => t.split(' ').slice(1).join(' ')).sort();
    expect(place(drawn(b.first))).toEqual(place(drawn(b.group)));
  });

  it('leaves curtains, swaying plants and surfaces that lie on others out of the depth copy', () => {
    const cloth = new THREE.MeshStandardMaterial(), leaves = new THREE.MeshStandardMaterial(), path = new THREE.MeshStandardMaterial({ polygonOffset: true });
    cloth.userData.cloth = true; leaves.userData.wind = true;
    const content = new THREE.Group(); content.add(item('a', 0, [cloth, leaves, path, red]), item('b', 500, [cloth, leaves, path, red]));
    const b = new Batcher(content); b.sync(); b.work(50);
    expect(b.stats).toMatchObject({ joined: 3, inside: 6 });
    expect(b.first.children.length).toBe(1);
    // An element whose parts are all joined is skipped as a whole; one with a curtain is not.
    expect(content.children.every((g) => g.visible)).toBe(true);
  });

  it('keeps elements pickable while they are unseen', () => {
    const content = new THREE.Group(); content.add(item('a', 0, [red]), item('b', 500, [red]));
    const b = new Batcher(content); b.sync(); b.work(50);
    const ray = new THREE.Raycaster(new THREE.Vector3(500, 0, 5000), new THREE.Vector3(0, 0, -1), 0, 1e5);
    expect(ray.intersectObjects(content.children, true)[0].object.userData.id).toBe('b');
  });

  it('shows an edit at once and joins only the materials it touched again', () => {
    const content = new THREE.Group(), a = item('a', 0, [red]), b1 = item('b', 500, [red]), c = item('c', 900, [blue]), e = item('e', 1300, [blue]);
    content.add(a, b1, c, e);
    const b = new Batcher(content); b.sync(); b.work(50);
    const blueMesh = b.group.children.find((m) => (m as THREE.Mesh).material === blue);
    // b moves: a new group takes its place.
    const b2 = item('b', 560, [red]);
    content.remove(b1); content.add(b2);
    b.sync();
    const want = drawn(item('a', 0, [red]), item('b', 560, [red]), item('c', 900, [blue]), item('e', 1300, [blue]));
    expect(drawn(content, b.group)).toEqual(want);
    expect(b.stats.stale).toBe(1);
    b.work(50);
    expect(drawn(content, b.group)).toEqual(want);
    expect(b.group.children.find((m) => (m as THREE.Mesh).material === blue)).toBe(blueMesh);
    // The first one comes back (undo), the other goes: again the same picture.
    content.remove(b2); content.add(b1);
    b.sync();
    expect(drawn(content, b.group)).toEqual(drawn(item('a', 0, [red]), item('b', 500, [red]), item('c', 900, [blue]), item('e', 1300, [blue])));
    b.clear();
    expect(b.group.children.length).toBe(0);
    expect(drawn(content).length).toBe(48);
  });

  it('takes an element out of the picture for a while without joining anything anew', () => {
    const content = new THREE.Group(), a = item('a', 0, [red, glass]), c = item('c', 900, [red, blue]), e = item('e', 1300, [blue]);
    content.add(a, c, e);
    const b = new Batcher(content); b.sync(); b.work(50);
    const all = drawn(content, b.group), without = drawn(item('a', 0, [red, glass]), item('e', 1300, [blue])), meshes = [...b.group.children];
    b.lend(c);
    expect(drawn(content, b.group)).toEqual(without);
    expect(b.pending).toBe(false);
    // An edit elsewhere, and what is joined because of it, leave it out too.
    const f = item('f', 2000, [red]);
    content.add(f); b.sync();
    expect(drawn(content, b.group)).toEqual([...without, ...drawn(item('f', 2000, [red]))].sort());
    b.work(50);
    expect(drawn(content, b.group)).toEqual([...without, ...drawn(item('f', 2000, [red]))].sort());
    content.remove(f); b.sync(); b.work(50);
    b.back(c);
    expect(drawn(content, b.group)).toEqual(all);
    // One that is only lent and comes back leaves the very same meshes.
    b.clear(); b.sync(); b.work(50);
    const same = [...b.group.children];
    b.lend(c); b.back(c);
    expect(drawn(content, b.group)).toEqual(all);
    expect(b.group.children).toEqual(same);
    expect(meshes.length).toBe(same.length);
  });
});
