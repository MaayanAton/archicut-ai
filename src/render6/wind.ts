// 6.0: the shared clock of gentle wind (curtains, plants): seconds, moved by the engine on every frame.
export const WIND_TIME = { value: 0 };

/** 6.1: how strongly the lamps show, 0 (day) … 1 (dark, or "lamps on by day"): for glowing water. Set by the engine. */
export const NIGHT = { value: 0 };

/** 6.1: the light of lit shades and strips (linear colour): dim while the lamps are off by day. Set by the engine. */
export const GLOW = { value: [1, 1, 1] as [number, number, number] };
