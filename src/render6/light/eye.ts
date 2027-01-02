// 6.1: how the eye gets used to the light of the room it is in. The working view uses it for every picture; the
// professional render asks it how bright the same place is seen, so that a dark room stays dark there too.

/** How bright a room is shown: the average light in it, times the exposure. */
const IN_ROOM = 0.2 / 0.55;
/** The eye gets used to a room this many times dimmer than outside (by day: a bedroom behind closed curtains; at night), and to one so much brighter (a kitchen at night). */
const MOST_SEEN = { day: 256, night: 32 }, LEAST_SEEN = 0.25;
/** The average light of a well lit room in the evening. At night the eye gets used to less than that only by half: dimmed lamps look dimmer, and a dark room stays dark. */
export const LIT = 0.1;

/** The most light a photo lets in, as a multiple of what the eye does: by day (a shady yard, a dark bathroom), and at night (which has to stay night) in a room and outside. */
const MOST = { day: 4, room: 2, night: 1.4 };
export const mostFor = (inside: boolean, night: number) => MOST.day * ((inside ? MOST.room : MOST.night) / MOST.day) ** night;

/** The brightness of a colour of light. */
export const lightOf = (c: ArrayLike<number>) => Math.max(1e-6, 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]);

/** How the eye gets used to a room with the average light `c`: how much more light it lets in than outside, and how dark the room still looks (1: as by day). */
export function eyeIn(c: ArrayLike<number>, { exposure, night }: { exposure: number; night: number }): { gain: number; dim: number } {
  const l = lightOf(c), dim = Math.min(1, l / LIT) ** (night / 2);
  return { gain: Math.max(LEAST_SEEN, Math.min(MOST_SEEN.day * (MOST_SEEN.night / MOST_SEEN.day) ** night, (IN_ROOM * dim) / l / exposure)), dim };
}
