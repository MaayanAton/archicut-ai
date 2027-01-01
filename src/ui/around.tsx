// 6.1: the neighbourhood around a project: its kind, other houses of the same kind, how far it reaches and where its street
// passes. Used for a house (building/Around61.tsx) and for a site (site/SiteAround.tsx).

import { AROUND_LABELS, AROUND_SIZES } from '../building/around61';
import type { AroundSettings } from '../building/types';
import { thumbUrl } from '../library/thumbs';
import { AROUND_KINDS } from '../town/around';
import { Seg } from './common';
import { Icons } from './icons';

/** Sides of the plan. */
const SIDES: { v: number; label: string }[] = [{ v: -90, label: 'למטה' }, { v: 90, label: 'למעלה' }, { v: 0, label: 'מימין' }, { v: 180, label: 'משמאל' }];
const nearest = (side: number) => SIDES.reduce((a, b) => (Math.cos(((side - b.v) * Math.PI) / 180) > Math.cos(((side - a.v) * Math.PI) / 180) ? b : a)).v;

interface Props { a: AroundSettings; set: (p: Partial<AroundSettings>) => void; /** Shows the project with its street (on this side of the plan). */ onSee?: (side: number) => void }

/** The kinds as cards, and other houses of the same kind. */
export function TownCards({ a, set, onSee }: Props) {
  return (
    <>
      <div className="around-cards" role="radiogroup" aria-label="סוג השכונה">
        {AROUND_KINDS.map((k) => (
          <button key={k} type="button" role="radio" aria-checked={a.kind === k} className={`roof-form ${a.kind === k ? 'on' : ''}`} title={AROUND_LABELS[k].hint} data-testid={`around-${k}`} onClick={() => set({ kind: k })}>
            <img src={thumbUrl(`around-${k}`)} alt="" width={120} height={80} loading="lazy" /><span>{AROUND_LABELS[k].label}</span>
          </button>
        ))}
      </div>
      <div className="row around-seed">
        <button type="button" className="btn sm" data-testid="around-next" onClick={() => set({ seed: a.seed + 1 })} title="אותו סוג שכונה, עם בתים אחרים">{Icons.house} בתים אחרים</button>
        <button type="button" className="btn sm ghost" disabled={a.seed <= 1} onClick={() => set({ seed: Math.max(1, a.seed - 1) })}>חזרה לקודמים</button>
        {onSee && <button type="button" className="btn sm ghost" data-testid="around-see" onClick={() => onSee(a.side)}>{Icons.eye} מבט על השכונה</button>}
      </div>
    </>
  );
}

export const TownSize = ({ a, set }: Props) => (
  <div><span className="small">כמה רחוק</span><Seg value={a.size} ariaLabel="גודל השכונה" options={AROUND_SIZES.map((s) => ({ v: s.v, label: s.label }))} onChange={(size) => set({ size })} />
    <p className="small muted">{AROUND_SIZES.find((s) => s.v === a.size)!.hint}</p></div>
);
export const TownSide = ({ a, set }: Props) => (
  <div><span className="small">הרחוב עובר, לפי התוכנית</span><Seg value={nearest(a.side)} ariaLabel="צד הרחוב" options={SIDES} onChange={(side) => set({ side })} /></div>
);
export const TownNote = () => <p className="small muted">זו המחשה של סביבה אפשרית, לא תוכנית של מקום אמיתי.</p>;
