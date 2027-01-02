// 6.1: a picture for a sheet of a house amid its garden and its neighbours, like a model on a white table: what stands
// between the camera and the house is left out.

import * as THREE from 'three';
import type { BuildingModel } from '../building/model';
import type { Outside } from '../building/outside';
import { buildingPicture, snapshotCamera, solidsBounds, visibleSolids } from '../building/three';
import type { BuildingData } from '../building/types';
import { surfacesOf } from '../surface/store';
import { pictureSolid } from './buildingScene';
import { finalOutside } from './outside';

/** The picture is as wide as the plot and this much more, mm; what stands beside it is seen around it. */
const BESIDE = 1000;

/** side: where the street is, degrees in the plan (-90 = below); the camera looks from there. */
export async function surroundedPicture(d: BuildingData, model: BuildingModel, out: Outside, view: 'iso' | 'persp', w: number, h: number): Promise<string | null> {
  const show = { levels: null, roofs: true, ceilings: false, furniture: true }, ortho = view !== 'persp', { box } = solidsBounds(visibleSolids(model, show));
  const xs = out.lot.map((p) => p.x), ys = out.lot.map((p) => p.y), by = BESIDE;
  const focus = { minX: Math.min(box.min.x, ...xs) - by, minY: Math.min(box.min.y, ...ys) - by, maxX: Math.max(box.max.x, ...xs) + by, maxY: Math.max(box.max.y, ...ys) + by, z0: d.groundLevel, z1: box.max.z };
  const c = new THREE.Vector3((focus.minX + focus.maxX) / 2, (focus.minY + focus.maxY) / 2, (focus.z0 + focus.z1) / 2), R = Math.hypot(focus.maxX - focus.minX, focus.maxY - focus.minY, focus.z1 - focus.z0) / 2;
  const az = THREE.MathUtils.degToRad((d.around?.side ?? -90) + (ortho ? 45 : 28)), dir = new THREE.Vector3(Math.cos(az), Math.sin(az), ortho ? 0.78 : 0.62).normalize();
  const camera = snapshotCamera(c, R, w / h, ortho, dir);
  camera.updateMatrixWorld(true);
  const around = await finalOutside(out, camera, { all: false, hide: true, house: box, ground: d.groundLevel, sun: new THREE.Vector3(0, 0, 1) });
  // (On a white table nothing leaves a shadow that is not there.)
  for (const o of around) o.traverse((x) => { if (x.userData.unseen) x.visible = false; });
  // Bare earth under what has no lawn of its own.
  const earth = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(out.lot.map((p) => new THREE.Vector2(p.x, p.y)))), new THREE.MeshStandardMaterial({ color: '#cfd8bd', roughness: 1 }));
  earth.position.z = d.groundLevel - 40; earth.receiveShadow = true;
  await surfacesOf(around);
  // The sun stands beside the camera, higher than it.
  const sun = { az: 90 - THREE.MathUtils.radToDeg(az) - 50, alt: 48 };
  const picture = await buildingPicture(d, model, view, w, h, show, ortho, { rich: true, solid: pictureSolid(d), focus, dir: [dir.x, dir.y, dir.z], around: [earth, ...around], sun });
  for (const o of [earth, ...around]) o.traverse((x) => (x as THREE.Mesh).geometry?.dispose());
  return picture;
}
