// 6.1: the shadows of a neighbourhood. The sun's shadow map is fitted closely around the project, so that every window bar
// has a clear shadow. The houses, trees and cars around it stand far beyond that map; they have a second one, wide and
// coarser, which is drawn again only when the sun moves or the neighbourhood changes: it costs nothing while one works.
// What is in one map is not in the other, and every surface takes the shadows of both.

import * as THREE from 'three';

/** Layer of what stands around the project. The cameras of the views see it; the pointer does not. */
export const AROUND = 2;
/** Layer of what gives them their shadow: also of what a view leaves out because it stands in the way. */
export const SHADE = 3;
/** A layer that nothing is on: with it a shadow camera uses its own layers and not those of the view. */
const OWN = 31;

const C = THREE.ShaderChunk;

C.shadowmap_pars_fragment += /* glsl */`
#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF ) && NUM_DIR_LIGHT_SHADOWS > 1
	#define WIDE_SHADOW
	// (shadowIntensity holds the turn of the soft edge: another one in every averaged frame.)
	float wideShadow() {
		DirectionalLightShadow s = directionalLightShadows[ 1 ];
		highp vec3 q = vDirectionalShadowCoord[ 1 ].xyz / vDirectionalShadowCoord[ 1 ].w;
		q.z += s.shadowBias;
		if ( min( q.x, q.y ) <= 0.0 || max( max( q.x, q.y ), q.z ) >= 1.0 ) return 1.0;
		vec2 r = s.shadowRadius / s.shadowMapSize;
		float turn = ( interleavedGradientNoise( gl_FragCoord.xy ) + s.shadowIntensity ) * PI2, sum = 0.0;
		sum += texture( directionalShadowMap[ 1 ], vec3( q.xy + vogelDiskSample( 0, 5, turn ) * r, q.z ) );
		sum += texture( directionalShadowMap[ 1 ], vec3( q.xy + vogelDiskSample( 1, 5, turn ) * r, q.z ) );
		sum += texture( directionalShadowMap[ 1 ], vec3( q.xy + vogelDiskSample( 2, 5, turn ) * r, q.z ) );
		sum += texture( directionalShadowMap[ 1 ], vec3( q.xy + vogelDiskSample( 3, 5, turn ) * r, q.z ) );
		sum += texture( directionalShadowMap[ 1 ], vec3( q.xy + vogelDiskSample( 4, 5, turn ) * r, q.z ) );
		return sum * 0.2;
	}
#endif
`;

const before = C.lights_fragment_begin, part = (from: string, to: string) => { const a = before.indexOf(from), b = before.indexOf(to, a); return a < 0 || b < 0 ? '' : before.slice(a, b + to.length); };
/** The loop over the lights that shine from one direction: the second one is only there for its map. */
const loop = part('for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {', '#pragma unroll_loop_end');
const body = loop.slice(loop.indexOf('{') + 1, loop.lastIndexOf('}')), shade = body.lastIndexOf('RE_Direct(');
export const patched = shade > 0;
if (patched) C.lights_fragment_begin = before.replace(loop, () => `for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
		#if ! defined( WIDE_SHADOW ) || ( UNROLLED_LOOP_INDEX != 1 )
		${body.slice(0, shade)}
		#if defined( WIDE_SHADOW ) && ( UNROLLED_LOOP_INDEX == 0 )
		if ( directLight.visible && receiveShadow ) directLight.color *= wideShadow();
		#endif
		${body.slice(shade)}
		#endif
	}
	#pragma unroll_loop_end`);

/** What the wide map shows: outlines (their hull) and the highest point, mm. */
export interface WideArea { hull: { x: number; y: number }[]; top: number }

/** The second light of the sun: it gives no light of its own, only the shadows of what is on the layer SHADE. */
export class WideShadow {
  readonly light = new THREE.DirectionalLight(0x000000, 0);
  private area: WideArea | null = null;
  private from = new THREE.Vector3();

  constructor() {
    const s = this.light.shadow;
    this.light.visible = false; this.light.castShadow = true;
    s.autoUpdate = false;
    s.camera.layers.set(SHADE);
    s.camera.up.set(0, 0, 1);
    // The turn of its soft edge (see above).
    s.intensity = 0;
  }

  /** The map around the project leaves out what is in this one. */
  static alone(sun: THREE.DirectionalLight) { sun.shadow.camera.layers.set(0); sun.shadow.camera.layers.enable(OWN); }

  get on() { return this.light.visible; }

  set(area: WideArea | null, on: boolean, size: number, radius: number) {
    const s = this.light.shadow, visible = on && !!area;
    if (this.light.visible !== visible || this.area !== area || s.mapSize.x !== size) this.redraw();
    if (s.map && (!visible || s.mapSize.x !== size)) { s.map.dispose(); s.map = null; }
    this.area = area; this.light.visible = visible;
    s.mapSize.set(size, size); s.radius = radius;
  }

  redraw() { this.light.shadow.needsUpdate = true; }

  /** Fits the map to the area as the sun sees it (dir: towards the sun). */
  aim(dir: THREE.Vector3, groundZ: number) {
    const a = this.area;
    if (!a || !this.on || !a.hull.length) return;
    if (this.from.distanceToSquared(dir) > 1e-12) this.redraw();
    this.from.copy(dir);
    const side = new THREE.Vector3(-dir.y, dir.x, 0).normalize(), up = new THREE.Vector3().crossVectors(dir, side), lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate(), q = new THREE.Vector3(), p = new THREE.Vector3();
    for (const h of a.hull) for (const z of [groundZ - 300, a.top]) { p.set(h.x, h.y, z); q.set(p.dot(side), p.dot(up), p.dot(dir)); lo.min(q); hi.max(q); }
    const mid = lo.clone().add(hi).multiplyScalar(0.5), w = (hi.x - lo.x) / 2 + 500, h = (hi.y - lo.y) / 2 + 500, deep = (hi.z - lo.z) / 2 + 1000;
    const c = new THREE.Vector3().addScaledVector(side, mid.x).addScaledVector(up, mid.y).addScaledVector(dir, mid.z), s = this.light.shadow, cam = s.camera;
    this.light.target.position.copy(c); this.light.target.updateMatrixWorld();
    this.light.position.copy(c).addScaledVector(dir, deep + 1000);
    cam.left = -w; cam.right = w; cam.bottom = -h; cam.top = h; cam.near = 1000; cam.far = 1000 + 2 * deep;
    cam.updateProjectionMatrix();
    // One point of the map covers this much, mm.
    const point = (2 * Math.max(w, h)) / s.mapSize.x;
    s.normalBias = point * 0.55;
    s.bias = -(point * 0.45) / (2 * deep);
  }

  dispose() { this.light.shadow.dispose(); }
}
