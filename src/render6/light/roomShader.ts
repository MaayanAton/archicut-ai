// 6.1: the light in the rooms, as the materials of the 3D view read it. For every point the shader finds the space it is
// in (a map of the plan), and takes the light from an even grid of points in that space: daylight from the windows, the
// sun on the floor, and everything that the surfaces throw back. The lamps of the same space shine directly; walls keep
// them out of the next one. Outside, all stays as it was: the sky and the landscape around.

import * as THREE from 'three';
import { IN_CELL, REACH } from './field';
import { PER_SHEET, RIM } from './cloth';
import { FAR, ROW, SIDE, SPREAD } from './shades';

/** Most levels of a building that the map holds. */
export const LEVELS = 8;
/** Texels of a room in the table before its lamps, and texels per lamp. The first row is for the lamps outside (field.ts). */
export const HEAD = 4, PER_LAMP = 3;
/** Lamps in one row of the table. */
const IN_ROW = 32;
/** The light of a strip in a case ends before this, mm (see roomLamp). */
export const FAR_IN = 10000;

const tiny = <T extends THREE.Texture>(t: T, inner?: THREE.PixelFormatGPU): T => { t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.unpackAlignment = 1; if (inner) t.internalFormat = inner; t.needsUpdate = true; return t; };
const map0 = new THREE.DataArrayTexture(new Uint16Array(4), 1, 1, 1);
map0.format = THREE.RGBAIntegerFormat; map0.type = THREE.UnsignedShortType; tiny(map0, 'RGBA16UI');
const tab0 = tiny(new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType));
const sh0 = new THREE.Data3DTexture(new Uint16Array(4), 1, 1, 1);
sh0.format = THREE.RGBAFormat; sh0.type = THREE.HalfFloatType; tiny(sh0);
/** (Black on all sides, drawn by nobody: a cube of single pixels.) */
const side0 = () => tiny(new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1));
const cube0 = tiny(new THREE.CubeTexture([side0(), side0(), side0(), side0(), side0(), side0()] as unknown as HTMLImageElement[]));
/** Stand-ins while there is no light of rooms (every sampler of a program must have a picture of its kind). */
export const EMPTY = { map: map0, tab: tab0, sh: sh0, cube: cube0 };

/** The soft edge of a shadow in a moving view: four looks, at ± these two places, px. */
export const SOFT = [1.1, 0.5, -0.5, 1.1] as const;

/** Shared by all materials. at.w = 0: not in use (previews, sheets, and views without rooms). */
export const ROOM = {
  uRoomMap: { value: map0 as THREE.DataArrayTexture },
  uRoomTab: { value: tab0 as THREE.DataTexture },
  uRoomSH: { value: sh0 as THREE.Data3DTexture },
  /** Corner of the map (x, y), cells per mm, number of levels + 1. */
  uRoomAt: { value: new THREE.Vector4() },
  /** Cells along x and y; how much of the light outside is shown (less while the camera is in a dim room). */
  uRoomSize: { value: new THREE.Vector4(1, 1, 1, 0) },
  /** What the lamps see from above (shades.ts), the size of a square in it, and the two directions of the soft edge, px. */
  uShade: { value: null as THREE.DepthTexture | null },
  uShadeAt: { value: new THREE.Vector2(1, 1) },
  uShadeSoft: { value: new THREE.Vector4(...SOFT) },
  /** The picture of a room all around (around.ts): from where it was made and which room it is (0: none), the room's box, and (lo.w) how fast it gets softer. */
  uSeen: { value: cube0 as THREE.CubeTexture },
  uSeenAt: { value: new THREE.Vector4() },
  uSeenLo: { value: new THREE.Vector4() },
  uSeenHi: { value: new THREE.Vector3() },
  /** Per level: from which height it counts, and its floor. */
  uRoomZ: { value: Array.from({ length: LEVELS }, () => new THREE.Vector2()) },
};

/** Whether the materials are made with this light (the quality level decides). */
export const rooms = { on: false };
/** Belongs to the program key of every lit material with a shader of its own. */
export const roomKey = () => (rooms.on ? '|rooms' : '');

const C = THREE.ShaderChunk;

C.lights_pars_begin += /* glsl */`
#ifdef ROOM_LIGHT
uniform highp usampler2DArray uRoomMap;
uniform highp sampler2D uRoomTab;
uniform highp sampler3D uRoomSH;
uniform highp vec4 uRoomAt;
uniform highp vec4 uRoomSize;
uniform highp vec2 uRoomZ[ ${LEVELS} ];
uniform highp sampler2DShadow uShade;
uniform highp vec2 uShadeAt;
uniform highp vec4 uShadeSoft;
uniform highp samplerCube uSeen;
uniform highp vec4 uSeenAt;
uniform highp vec4 uSeenLo;
uniform highp vec3 uSeenHi;
struct RoomHit { int id; int other; float share; };
// Light on white surfaces along the three axes: the mean of both ways (a), and half of what one way has more (m).
struct RoomSH { vec3 ar; vec3 mr; vec3 ag; vec3 mg; vec3 ab; vec3 mb; };

// give: by so much (mm) a room may begin lower and end higher than the map says.
RoomHit roomOf( const in highp vec3 p, const in highp float give ) {
	highp vec2 q = ( p.xy - uRoomAt.xy ) * uRoomAt.z;
	if ( q.x >= 0.0 && q.y >= 0.0 && q.x < uRoomSize.x && q.y < uRoomSize.y ) {
		ivec2 c = ivec2( q );
		for ( int l = int( uRoomAt.w ) - 2; l >= 0; l -- ) {
			if ( p.z + give < uRoomZ[ l ].x ) continue;
			uvec4 m = texelFetch( uRoomMap, ivec3( c, l ), 0 );
			if ( m.r > 0u && p.z - give < uRoomZ[ l ].y + float( m.g ) ) {
				if ( m.a == 0u ) return RoomHit( int( m.r ), 0, 0.0 );
				// Near a door the light of both rooms blends, without steps from one cell of the map to the next.
				highp vec2 f = q - 0.5, o = floor( f );
				vec2 t = f - o, sum = vec2( 0.0 );
				for ( int k = 0; k < 4; k ++ ) {
					ivec2 e = ivec2( k & 1, k >> 1 );
					uvec4 n = texelFetch( uRoomMap, ivec3( clamp( ivec2( o ) + e, ivec2( 0 ), ivec2( uRoomSize.xy ) - 1 ), l ), 0 );
					float w = ( e.x == 1 ? t.x : 1.0 - t.x ) * ( e.y == 1 ? t.y : 1.0 - t.y ), v = float( n.a ) / 65535.0;
					if ( n.r == m.r && ( n.b == m.b || n.a == 0u ) ) sum += w * vec2( v, 1.0 );
					else if ( n.r == m.b && n.b == m.r ) sum += w * vec2( 1.0 - v, 1.0 );
				}
				return RoomHit( int( m.r ), int( m.b ), sum.x / max( sum.y, 1e-4 ) );
			}
		}
	}
	return RoomHit( 0, 0, 0.0 );
}

// A place in the picture of the light; deep: from one of its five parts to the next.
void roomRead( const in highp vec3 u, const in highp float deep, const in float k, inout RoomSH s ) {
	highp vec3 o = vec3( 0.0, 0.0, deep );
	vec4 r = k * texture( uRoomSH, u ), g = k * texture( uRoomSH, u + o ), b = k * texture( uRoomSH, u + 2.0 * o ), v = k * texture( uRoomSH, u + 3.0 * o );
	vec2 w = k * texture( uRoomSH, u + 4.0 * o ).xy;
	s.ar += r.xyz; s.ag += g.xyz; s.ab += b.xyz;
	s.mr += vec3( r.w, v.xy ); s.mg += vec3( g.w, v.zw ); s.mb += vec3( b.w, w );
}

void roomGrid( const in int id, const in highp vec3 p, const in float k, inout RoomSH s ) {
	highp vec4 o = texelFetch( uRoomTab, ivec2( 0, id ), 0 ), d = texelFetch( uRoomTab, ivec2( 1, id ), 0 ), a = texelFetch( uRoomTab, ivec2( 2, id ), 0 ), q = texelFetch( uRoomTab, ivec2( 3, id ), 0 );
	highp vec3 c = clamp( ( p - o.xyz ) * d.xyz, vec3( 0.0 ), vec3( a.zw, q.x ) - 1.0 ) + 0.5, t = 1.0 / vec3( textureSize( uRoomSH, 0 ) );
	roomRead( vec3( ( c.xy + a.xy ) * t.xy, c.z * t.z ), q.y * t.z, k, s );
}

#ifdef THROUGH
// Thick curtains: the light right behind the one that p is a part of, and which way that is (cloth.ts). false: p is none.
bool roomCloth( const in int id, const in highp vec3 p, inout RoomSH s, out vec3 way ) {
	highp vec2 q = texelFetch( uRoomTab, ivec2( 3, id ), 0 ).yw;
	way = vec3( 0.0 );
	for ( int i = 0; i < int( q.y ); i ++ ) {
		int x = ${HEAD + IN_ROW * PER_LAMP} + i * ${PER_SHEET};
		highp vec4 a = texelFetch( uRoomTab, ivec2( x, id ), 0 ), b = texelFetch( uRoomTab, ivec2( x + 1, id ), 0 ), c = texelFetch( uRoomTab, ivec2( x + 2, id ), 0 );
		highp vec2 o = p.xy - a.xy, l = vec2( dot( o, a.zw ), p.z - b.x );
		float off = dot( o, vec2( - a.w, a.z ) );
		if ( off > 15.0 || off < - b.w - 15.0 || l.x < - 40.0 || l.x > b.y + 40.0 || l.y < - 40.0 || l.y > b.z + 40.0 ) continue;
		highp vec3 t = 1.0 / vec3( textureSize( uRoomSH, 0 ) );
		highp vec2 u = clamp( ( l - ${RIM.toFixed(1)} ) / ( b.yz - ${(2 * RIM).toFixed(1)} ), 0.0, 1.0 ) * ( c.zw - 1.0 ) + 0.5;
		roomRead( vec3( ( u + c.xy ) * t.xy, 0.5 * t.z ), q.x * t.z, 1.0, s );
		way = vec3( - a.w, a.z, 0.0 );
		return true;
	}
	return false;
}
#endif

// Light on a white surface that faces n (divided by PI). Exact for what faces along an axis: walls, floors, ceilings. For
// all others it is exact for light from one half of all directions and for a single ray, and a mixture between them.
vec3 roomOn( const in RoomSH s, const in vec3 n ) {
	vec3 q = n * n, d = vec3( dot( s.mr, n ), dot( s.mg, n ), dot( s.mb, n ) );
	float ray = smoothstep( 0.33, 0.6, length( s.mg ) / max( s.ag.x + s.ag.y + s.ag.z, 1e-7 ) );
	return max( vec3( 0.0 ), vec3( dot( q, s.ar - ray * abs( s.mr ) ), dot( q, s.ag - ray * abs( s.mg ) ), dot( q, s.ab - ray * abs( s.mb ) ) ) + d + ray * abs( d ) );
}
// What is seen in a direction, as softly as the grid knows it.
vec3 roomSeen( const in RoomSH s, const in vec3 d, const in float rough ) {
	vec3 v = max( vec3( 0.0 ), vec3( dot( s.ar, vec3( 1.0 ) ), dot( s.ag, vec3( 1.0 ) ), dot( s.ab, vec3( 1.0 ) ) ) / 3.0 + 1.5 * vec3( dot( s.mr, d ), dot( s.mg, d ), dot( s.mb, d ) ) );
	return mix( v, roomOn( s, d ), smoothstep( 0.35, 0.9, rough ) );
}

// The same for smooth surfaces, from the picture of the room: where the way from p along d ends at the walls of the room,
// seen from the place that the picture was made from.
vec3 roomMirror( const in int id, const in highp vec3 p, const in vec3 d, const in float rough, const in vec3 soft ) {
	if ( id != int( uSeenAt.w ) || rough > 0.6 ) return soft;
	highp vec3 way = d + 1e-5, a = ( uSeenLo.xyz - p ) / way, b = ( uSeenHi - p ) / way, m = max( a, b );
	highp vec3 q = p + way * max( 0.0, min( m.x, min( m.y, m.z ) ) ) - uSeenAt.xyz;
	vec3 c = textureLod( uSeen, q, log2( max( 1.0, uSeenLo.w * rough * rough ) ) ).rgb;
	return mix( c, soft, smoothstep( 0.25, 0.6, rough ) );
}

// A lamp: the light that arrives at p and its direction (a strip counts along its whole length). a.w tells what it is:
// 0 a bulb; 1 to 1.8 a spot along h.xyz, its cone in the fraction; 2 a bare strip; from 2.1 a strip that shines to one
// side only: across its length, towards (b.w, 2 h.w, (a.w - 3) / 0.9). When that is shorter than 1, the strip is in a
// case: its light gets no further than that part of ${FAR_IN} mm, and not past its ends.
void roomLamp( const in highp vec4 a, const in highp vec4 b, const in highp vec4 h, const in highp vec3 p, out vec3 color, out vec3 dir ) {
	highp vec3 L = a.xyz - p;
	float f;
	if ( a.w > 1.9 ) {
		highp float len = 2.0 * length( h.xyz );
		highp vec3 u = 2.0 * h.xyz / len, A = L - h.xyz;
		highp float t0 = - dot( A, u ), D2 = max( dot( A, A ) - t0 * t0, 900.0 ), x0 = - t0, x1 = len - t0, r0 = inversesqrt( D2 + x0 * x0 ), r1 = inversesqrt( D2 + x1 * x1 );
		highp vec3 C = A + t0 * u, V;
		if ( a.w > 2.05 ) {
			highp vec3 way = vec3( b.w, 2.0 * h.w, ( a.w - 3.0 ) / 0.9 );
			highp float D = sqrt( D2 ), part = length( way ), to = max( 0.0, - dot( C, way ) ) / part;
			if ( part < 0.99 ) to *= ( 1.0 - smoothstep( 0.75, 1.0, D / ( part * ${FAR_IN.toFixed(1)} ) ) ) * ( 1.0 - smoothstep( 0.0, 50.0, max( x0, - x1 ) ) );
			V = 2.0 * to * ( C * ( ( x1 * r1 * r1 - x0 * r0 * r0 ) + ( atan( x1 / D ) - atan( x0 / D ) ) / D ) / D2 - u * ( r1 * r1 - r0 * r0 ) );
		} else V = C * ( x1 * r1 - x0 * r0 ) / D2 - u * ( r1 - r0 );
		highp float v = length( V );
		dir = V / max( v, 1e-12 ); f = v / len;
	} else {
		highp float d2 = dot( L, L ), d = sqrt( d2 );
		dir = L / max( d, 1e-3 ); f = 1.0 / ( d2 + 15000.0 );
		if ( b.w > 0.0 ) { float q = d / b.w; q *= q; f *= pow2( saturate( 1.0 - q * q ) ); }
		if ( a.w > 0.5 ) { float edge = ( a.w - 1.0 ) / 0.8; f *= smoothstep( edge, 1.0 - 0.17 * ( 1.0 - edge ), - dot( dir, h.xyz ) ); }
	}
	color = b.rgb * f;
}

// The lamps that reach a place outside: t is the head of their part of the table (the plan is divided into squares), list
// gets three of them in each number. Returns the most there can be.
int lampsHere( const in highp vec4 t, const in highp vec2 p, out highp vec4 list ) {
	highp vec4 o = texelFetch( uRoomTab, ivec2( 0, 0 ), 0 );
	highp vec2 q = ( p - o.xy ) * o.z;
	list = vec4( 0.0 );
	if ( q.x < 0.0 || q.y < 0.0 || q.x >= o.w || q.y >= t.x ) return 0;
	int c = int( q.y ) * int( o.w ) + int( q.x ), w = textureSize( uRoomTab, 0 ).x;
	list = texelFetch( uRoomTab, ivec2( c % w, int( t.z ) + c / w ), 0 );
	return ${IN_CELL};
}
// Outside, the light of a lamp ends softly where it is too weak to be seen (reachOf in field.ts): every square has only the lamps that reach it.
float lampReach( const in highp vec4 a, const in highp vec4 b, const in highp vec4 h, const in highp vec3 p ) {
	highp vec3 L = p - a.xyz;
	if ( a.w > 1.9 ) L -= h.xyz * clamp( dot( L, h.xyz ) / max( 1.0, dot( h.xyz, h.xyz ) ), - 1.0, 1.0 );
	highp float q = dot( L, L ) / ( ${(REACH * REACH).toFixed(1)} * sqrt( max( b.r, max( b.g, b.b ) ) ) );
	return pow2( saturate( 1.0 - q * q ) );
}

// How much of a lamp is seen from p (n: which way the surface faces): code tells the lamp's square and where its own body ends.
float lampSeen( const in highp float code, const in highp vec3 lamp, const in highp vec3 p, const in vec3 n ) {
	highp float tile = floor( code ) - 1.0, near = fract( code ) * 4096.0;
	highp vec3 d = p - lamp;
	d += n * ( 5.0 + ${(2.6 * 2 * SPREAD / SIDE).toFixed(5)} * max( 0.0, - d.z ) );
	highp float z = - d.z;
	if ( z <= near ) return 1.0;
	highp vec2 u = d.xy / ( z * ${SPREAD.toFixed(3)} );
	float edge = max( abs( u.x ), abs( u.y ) );
	if ( edge >= 0.97 ) return 1.0;
	highp float at = ${FAR.toFixed(1)} / ( ${FAR.toFixed(1)} - near ) * ( 1.0 - near / z );
	highp vec2 c = ( vec2( mod( tile, ${ROW.toFixed(1)} ), floor( tile / ${ROW.toFixed(1)} ) ) + 0.5 + 0.5 * u ) * uShadeAt;
	highp vec2 a = uShadeSoft.xy * uShadeAt / ${SIDE.toFixed(1)}, b = uShadeSoft.zw * uShadeAt / ${SIDE.toFixed(1)};
	float s = texture( uShade, vec3( c + a, at ) ) + texture( uShade, vec3( c - a, at ) ) + texture( uShade, vec3( c + b, at ) ) + texture( uShade, vec3( c - b, at ) );
	return mix( 0.25 * s, 1.0, smoothstep( 0.8, 0.97, edge ) );
}
#endif
`;

C.lights_fragment_begin += /* glsl */`
#if defined( ROOM_LIGHT ) && defined( STANDARD )
	RoomHit roomHit = RoomHit( 0, 0, 0.0 );
	RoomSH roomSH = RoomSH( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	#ifdef THROUGH
		// Thin cloth and leaves: a part of the sun's light comes through from behind.
		vec3 through = THROUGH * RECIPROCAL_PI * material.diffuseContribution;
		#if NUM_DIR_LIGHTS > 0
			reflectedLight.directDiffuse = ( 1.0 - THROUGH ) * reflectedLight.directDiffuse + through * saturate( - dot( geometryNormal, directLight.direction ) ) * directLight.color;
		#endif
	#endif
	if ( uRoomAt.w > 0.5 ) {
		highp vec3 roomP = ( ( vec4( geometryPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
		vec3 roomG = normalize( ( vec4( nonPerturbedNormal, 0.0 ) * viewMatrix ).xyz );
		// Upright faces up to the line where they end: there the middle of a pixel can lie beyond it, and under a sloping
		// ceiling the map knows the height only in the middle of its cells. Such a point had the light of outside: a bright dot.
		highp float roomGive = clamp( fwidth( roomP.z ), 60.0, 120.0 );
		roomHit = roomOf( roomP + 60.0 * roomG, abs( roomG.z ) < 0.5 ? roomGive : 0.0 );
		if ( roomHit.id > 0 ) {
			roomGrid( roomHit.id, roomP, 1.0 - roomHit.share, roomSH );
			if ( roomHit.share > 0.0 ) roomGrid( roomHit.other, roomP, roomHit.share, roomSH );
			#ifndef USE_SHADOWMAP
				// Without shadows the sun would shine through the walls: in rooms only what surfaces throw back remains of it.
				reflectedLight.directDiffuse = reflectedLight.directSpecular = vec3( 0.0 );
			#elif defined( CLEAR_GLASS )
				// The sun goes through clear glass and leaves no light on it.
				reflectedLight.directDiffuse = vec3( 0.0 );
			#endif
		}
		for ( int side = 0; side < 2; side ++ ) {
			int rid = side == 0 ? roomHit.id : roomHit.other;
			float part = side == 0 ? 1.0 - roomHit.share : roomHit.share;
			if ( part <= 0.0 ) break;
			highp vec4 lampT = texelFetch( uRoomTab, ivec2( 1, rid ), 0 ), lampList = vec4( 0.0 );
			int n = int( lampT.w );
			if ( rid == 0 && n > 0 ) n = lampsHere( lampT, roomP.xy, lampList );
			for ( int i = 0; i < n; i ++ ) {
				int which = i, row = rid;
				if ( rid == 0 ) {
					which = ( int( lampList[ i / 3 ] ) >> ( 8 * ( i % 3 ) ) ) & 255;
					if ( which == 255 ) break;
					row = int( lampT.y ) + which / ${IN_ROW}; which %= ${IN_ROW};
				}
				int x = ${HEAD} + which * ${PER_LAMP};
				vec3 dir;
				highp vec4 lampA = texelFetch( uRoomTab, ivec2( x, row ), 0 ), lampB = texelFetch( uRoomTab, ivec2( x + 1, row ), 0 ), lampH = texelFetch( uRoomTab, ivec2( x + 2, row ), 0 );
				roomLamp( lampA, lampB, lampH, roomP, directLight.color, dir );
				if ( rid == 0 ) directLight.color *= lampReach( lampA, lampB, lampH, roomP );
				#ifdef CLEAR_GLASS
					// The clear shade of a lamp is not lit up by the bulb inside it.
					directLight.color *= smoothstep( 120.0, 500.0, distance( lampA.xyz, roomP ) );
				#endif
				if ( lampH.w >= 1.0 ) directLight.color *= lampSeen( lampH.w, lampA.xyz, roomP, dot( roomG, dir ) < 0.0 ? - roomG : roomG );
				directLight.color *= part;
				directLight.direction = normalize( ( viewMatrix * vec4( dir, 0.0 ) ).xyz );
				directLight.visible = true;
				float rough = material.roughness, bar = lampA.w > 1.9 ? 0.5 * length( lampH.xyz ) / max( 200.0, distance( lampA.xyz, roomP ) ) : 0.0;
				// A strip is seen as a long soft gleam, not as a dot.
				if ( bar > 0.0 ) material.roughness = sqrt( min( 1.0, rough * rough + bar ) );
				#ifdef USE_CLEARCOAT
					float coat = material.clearcoatRoughness;
					if ( bar > 0.0 ) material.clearcoatRoughness = sqrt( min( 1.0, coat * coat + bar ) );
				#endif
				RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
				material.roughness = rough;
				#ifdef USE_CLEARCOAT
					material.clearcoatRoughness = coat;
				#endif
				#ifdef THROUGH
					reflectedLight.directDiffuse += through * saturate( - dot( geometryNormal, directLight.direction ) ) * directLight.color;
				#endif
			}
		}
	}
#endif
`;

C.lights_fragment_maps = /* glsl */`
#if defined( ROOM_LIGHT ) && defined( STANDARD )
	if ( roomHit.id > 0 ) {
		vec3 roomN = normalize( ( vec4( geometryNormal, 0.0 ) * viewMatrix ).xyz );
		// (A dark room is not black: a little of the night's own light.)
		irradiance *= uRoomSize.w * texelFetch( uRoomTab, ivec2( 3, roomHit.id ), 0 ).z;
		highp vec3 roomQ = ( ( vec4( geometryPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
		#ifdef THROUGH
			RoomSH clothSH = RoomSH( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
			vec3 clothN;
			if ( roomCloth( roomHit.id, roomQ, clothSH, clothN ) ) {
				bool rear = dot( roomN, clothN ) > 0.0;
				vec3 lit = rear ? roomOn( clothSH, roomN ) : roomOn( roomSH, roomN ), past = rear ? roomOn( roomSH, - roomN ) : roomOn( clothSH, - roomN );
				iblIrradiance = PI * mix( lit, past, THROUGH );
			} else iblIrradiance = PI * mix( roomOn( roomSH, roomN ), roomOn( roomSH, - roomN ), THROUGH );
		#else
			iblIrradiance = PI * roomOn( roomSH, roomN );
		#endif
		vec3 roomR = normalize( ( vec4( mix( reflect( - geometryViewDir, geometryNormal ), geometryNormal, pow4( material.roughness ) ), 0.0 ) * viewMatrix ).xyz );
		radiance = roomMirror( roomHit.id, roomQ, roomR, material.roughness, roomSeen( roomSH, roomR, material.roughness ) );
		#ifdef USE_CLEARCOAT
			vec3 roomC = normalize( ( vec4( reflect( - geometryViewDir, geometryClearcoatNormal ), 0.0 ) * viewMatrix ).xyz );
			clearcoatRadiance = roomMirror( roomHit.id, roomQ, roomC, material.clearcoatRoughness, roomSeen( roomSH, roomC, material.clearcoatRoughness ) );
		#endif
	} else {
#endif
${C.lights_fragment_maps}
#if defined( ROOM_LIGHT ) && defined( STANDARD )
	}
#endif
`;

C.opaque_fragment = /* glsl */`
#if defined( ROOM_LIGHT ) && defined( STANDARD )
	if ( uRoomAt.w > 0.5 && roomHit.id == 0 ) outgoingLight *= uRoomSize.z;
#endif
${C.opaque_fragment}`;
