// 6.1: the sun on the dome of the sky, seen from above and turned like the plan: the middle is straight up, the rim is
// the horizon. The line is the sun's way on the chosen day. Dragging the sun puts it where one wants it.

import { useRef } from 'react';
import { sunAzAlt, sunTimes } from '../../render6/sun';

const R = 62, C = 80, RAD = Math.PI / 180;
/** Place on the dial (y down) of a direction: degrees clockwise from north, degrees above the horizon. */
export const dialAt = (az: number, alt: number, north: number): [number, number] => { const a = (az - north) * RAD, r = R * (1 - Math.max(0, Math.min(90, alt)) / 90); return [Math.sin(a) * r, -Math.cos(a) * r]; };
/** The direction of a place on the dial. */
export function dialSun(x: number, y: number, north: number): { az: number; alt: number } {
  const r = Math.min(R, Math.hypot(x, y)), az = Math.atan2(x, -y) / RAD + north;
  return { az: Math.round(((az % 360) + 360) % 360), alt: Math.round(90 * (1 - r / R)) };
}
const WINDS = [{ az: 0, t: 'צ' }, { az: 90, t: 'מז' }, { az: 180, t: 'ד' }, { az: 270, t: 'מע' }];
/** Name of a direction of the compass. */
export const windName = (az: number) => ['צפון', 'צפון־מזרח', 'מזרח', 'דרום־מזרח', 'דרום', 'דרום־מערב', 'מערב', 'צפון־מערב'][Math.round((((az % 360) + 360) % 360) / 45) % 8];

export function SunDial({ az, alt, day, lat, north, onChange }: { az: number; alt: number; day: number; lat: number; north: number; onChange: (v: { az: number; alt: number }) => void }) {
  const svg = useRef<SVGSVGElement>(null);
  const put = (e: React.PointerEvent) => {
    const b = svg.current!.getBoundingClientRect(), k = (C * 2) / b.width;
    onChange(dialSun((e.clientX - b.left) * k - C, (e.clientY - b.top) * k - C, north));
  };
  const t = sunTimes(day, lat), way: string[] = [];
  for (let i = 0; i <= 48; i++) { const s = sunAzAlt({ hour: t.rise + ((t.set - t.rise) * i) / 48, day, lat }); way.push(dialAt(s.az, s.alt, north).map((v) => v.toFixed(1)).join(',')); }
  const [x, y] = dialAt(az, alt, north), up = alt > 0;
  return (
    <svg ref={svg} className="sun-dial" viewBox={`${-C} ${-C} ${C * 2} ${C * 2}`} data-testid="sun-dial" role="img" aria-label={`השמש מכיוון ${windName(az)}, ${Math.round(alt)}° מעל האופק. אפשר לגרור אותה.`}
      onPointerDown={(e) => { e.preventDefault(); svg.current!.setPointerCapture(e.pointerId); put(e); }} onPointerMove={(e) => { if (e.buttons && svg.current!.hasPointerCapture(e.pointerId)) put(e); }}>
      <circle r={R} className="dome" />
      <circle r={(R * 2) / 3} className="ring" /><circle r={R / 3} className="ring" />
      <polyline points={way.join(' ')} className="way" />
      <rect x={-9} y={-7} width={18} height={14} rx={1.5} className="house" />
      {WINDS.map((w) => { const [a, b] = dialAt(w.az, 0, north); return <text key={w.t} x={(a * (R + 10)) / R} y={(b * (R + 10)) / R + 4} className={w.az ? '' : 'north'}>{w.t}</text>; })}
      <line x1={x} y1={y} x2={0} y2={0} className="beam" />
      <circle cx={x} cy={y} r={8} className={`sun ${up ? '' : 'down'}`} />
    </svg>
  );
}
