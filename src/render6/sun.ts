// 6.0: the sun's position for a time of day, a date and a latitude (default: central Israel, 32° N), and the light
// colours that go with it. This is a visual simulation for renderings. It is NOT an architectural shading study:
// it ignores the equation of time, daylight saving, refraction and the longitude within the time zone.

export interface SunSettings {
  /** Hours, local solar time (6.5 = 06:30). */
  hour: number;
  /** Day of the year, 1..365 (172 ≈ 21 June). */
  day: number;
  /** Latitude, degrees (north positive). */
  lat: number;
}

export const DEFAULT_SUN: SunSettings = { hour: 15.5, day: 230, lat: 32 };

export const TIME_PRESETS: { id: string; label: string; hour: number }[] = [
  { id: 'sunrise', label: 'זריחה', hour: 6.1 },
  { id: 'morning', label: 'בוקר', hour: 9 },
  { id: 'noon', label: 'צהריים', hour: 12.5 },
  { id: 'afternoon', label: 'אחר הצהריים', hour: 15.5 },
  { id: 'sunset', label: 'שקיעה', hour: 18.95 },
  { id: 'evening', label: 'ערב', hour: 19.6 },
  { id: 'night', label: 'לילה', hour: 22.5 },
];

const RAD = Math.PI / 180;

/** Sunrise and sunset (solar hours) of a day at a latitude: when the sun's centre is 0.8° below the horizon. */
export function sunTimes(day: number, lat: number): { rise: number; set: number } {
  const decl = -23.44 * Math.cos(((360 / 365) * (day + 10)) * RAD) * RAD;
  const cosH = (Math.sin(-0.8 * RAD) - Math.sin(lat * RAD) * Math.sin(decl)) / (Math.cos(lat * RAD) * Math.cos(decl));
  const H = Math.acos(Math.max(-1, Math.min(1, cosH))) / RAD / 15;
  return { rise: 12 - H, set: 12 + H };
}

/** The hour of a time preset on a given day: sunrise, sunset and evening follow the season. */
export function presetHour(id: string, day: number, lat: number): number {
  const t = sunTimes(day, lat);
  if (id === 'sunrise') return t.rise + 0.25;
  if (id === 'sunset') return t.set - 0.4;
  if (id === 'evening') return t.set + 0.45;
  return TIME_PRESETS.find((p) => p.id === id)?.hour ?? 12;
}

/**
 * Sun direction in the plan frame: az = degrees clockwise from north, alt = degrees above the horizon.
 * north = direction of north on the plan (degrees from +Y, counter-clockwise), as stored in the project.
 */
export function sunAzAlt(s: SunSettings): { az: number; alt: number } {
  const decl = -23.44 * Math.cos(((360 / 365) * (s.day + 10)) * RAD);
  const H = (s.hour - 12) * 15; // hour angle, degrees
  const lat = s.lat * RAD, d = decl * RAD, h = H * RAD;
  const sinAlt = Math.sin(lat) * Math.sin(d) + Math.cos(lat) * Math.cos(d) * Math.cos(h);
  const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
  const cosAz = (Math.sin(d) - Math.sin(alt) * Math.sin(lat)) / (Math.cos(alt) * Math.cos(lat) || 1e-6);
  let az = Math.acos(Math.max(-1, Math.min(1, cosAz))) / RAD;
  if (H > 0) az = 360 - az;
  return { az, alt: alt / RAD };
}

/** Unit vector to the sun in world coordinates (Z up), turning the compass by the plan's north. */
export function sunVector(az: number, alt: number, northDeg = 0): [number, number, number] {
  // North on the plan points to angle (90 + north) degrees from +X; azimuth turns clockwise from north.
  const a = (90 + northDeg - az) * RAD, e = alt * RAD;
  return [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)];
}

/** Black-body colour of a temperature (Kelvin), as linear RGB 0..1 (Tanner Helland's fit). */
export function kelvin(k: number): [number, number, number] {
  const t = k / 100;
  let r: number, g: number, b: number;
  if (t <= 66) { r = 255; g = 99.47 * Math.log(t) - 161.12; b = t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04; }
  else { r = 329.7 * Math.pow(t - 60, -0.1332); g = 288.12 * Math.pow(t - 60, -0.0755); b = 255; }
  const c = (v: number) => Math.pow(Math.max(0, Math.min(255, v)) / 255, 2.2);
  return [c(r), c(g), c(b)];
}

/** Light of the sun and the sky for a sun altitude: colours (linear) and intensities for the renderer. */
export function daylight(alt: number): { sun: [number, number, number]; sunI: number; sky: [number, number, number]; skyI: number; night: number; exposure: number } {
  // Warm and weak near the horizon, white at noon; below the horizon only the moon and the sky glow remain.
  const temp = alt <= 0 ? 4000 : 2300 + 3500 * Math.min(1, Math.pow(alt / 45, 0.6));
  const sunI = alt <= -2 ? 0 : 3.2 * Math.min(1, Math.max(0, (alt + 2) / 14)) ** 1.3;
  const night = alt >= 2 ? 0 : alt <= -8 ? 1 : (2 - alt) / 10;
  const skyT = alt > 10 ? 9000 : alt > 0 ? 6500 + 250 * alt : 7500;
  const skyI = 0.12 + 0.88 * Math.min(1, Math.max(0, (alt + 6) / 20));
  // Exposure keeps dusk and night readable without making noon look washed out.
  const exposure = 0.85 + 0.9 * night + (alt > 0 && alt < 12 ? 0.25 * (1 - alt / 12) : 0);
  return { sun: kelvin(temp), sunI, sky: kelvin(skyT), skyI, night, exposure };
}

export const fmtHour = (h: number) => {
  const hh = Math.floor(((h % 24) + 24) % 24), mm = Math.round((h - Math.floor(h)) * 60) % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
};

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const CUM = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365];
export function fmtDay(day: number): string {
  const d = Math.max(1, Math.min(365, Math.round(day)));
  const m = CUM.findIndex((c, i) => d > c && d <= CUM[i + 1]);
  return `${d - CUM[m]} ב${MONTHS[m]}`;
}
