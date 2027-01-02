// 6.0 template gallery: real projects to start from (houses, an apartment, rooms, a garden, a park, a lane, a small
// neighbourhood and a residential compound). The pictures are rendered here, in the browser, from the template's
// own data with the app's 3D renderer, one after another so the screen stays responsive.

import { useEffect, useState } from 'react';
import { navigate } from '../App';
import { useStore } from '../document/store';
import { PROJECT_TYPE_LABELS } from '../document/types';
import { TEMPLATES6, TEMPLATE_GROUPS, projectFromTemplate, templatePreviewData, type Template6, type TemplateGroup } from '../document/templates6';
import type { BuildingData } from '../building/types';
import type { SiteData } from '../site/types';
import { buildSiteModel } from '../site/section';
import { renderSnapshot } from '../site/three';
import { designShot } from './building/Design6';
import { Dialog, Seg, toast } from './common';
import { Icons } from './icons';

const PW = 480, PH = 300;
const cache = new Map<string, string | null>();
const waiting = new Set<(id: string) => void>();
let queue: Template6[] = [];
let running = false;

/** Crops a picture on a white background to its content, keeping the card's proportions. */
async function cropToContent(url: string, w: number, h: number): Promise<string> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y += 2) for (let x = 0; x < c.width; x += 2) {
    const i = (y * c.width + x) * 4;
    if (px[i] < 245 || px[i + 1] < 245 || px[i + 2] < 245) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return url;
  let bw = (x1 - x0) * 1.08, bh = (y1 - y0) * 1.08;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  if (bw / bh > w / h) bh = (bw * h) / w; else bw = (bh * w) / h;
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  const o = out.getContext('2d')!;
  o.fillStyle = '#fff';
  o.fillRect(0, 0, w, h);
  o.drawImage(img, cx - bw / 2, cy - bh / 2, bw, bh, 0, 0, w, h);
  return out.toDataURL('image/jpeg', 0.85);
}

async function renderPreview(t: Template6): Promise<string | null> {
  try {
    const d = templatePreviewData(t);
    if (t.type === 'building') return await designShot(d as BuildingData, null, PW, PH, 0.82);
    const sd = d as SiteData;
    const png = renderSnapshot(sd, buildSiteModel(sd), 'persp', PW * 2, PH * 2);
    return png ? await cropToContent(png, PW, PH) : null;
  } catch (e) {
    console.error(e);
    return null;
  }
}

function pump() {
  if (running) return;
  const t = queue.shift();
  if (!t) return;
  running = true;
  // Let the browser paint first (the dialog, the spinner) before the heavy work of one picture.
  setTimeout(async () => {
    if (!cache.has(t.id)) cache.set(t.id, await renderPreview(t));
    running = false;
    for (const f of waiting) f(t.id);
    pump();
  }, 40);
}

/** The template's picture: from the cache, or queued and rendered when its turn comes. */
function usePreview(t: Template6): string | null | undefined {
  const [, tick] = useState(0);
  useEffect(() => {
    if (cache.has(t.id)) return;
    const f = (id: string) => id === t.id && tick((n) => n + 1);
    waiting.add(f);
    if (!queue.includes(t)) queue.push(t);
    pump();
    return () => {
      waiting.delete(f);
      queue = queue.filter((q) => q !== t);
    };
  }, [t]);
  return cache.get(t.id);
}

function TemplateCard({ t, onOpen }: { t: Template6; onOpen: (t: Template6) => void }) {
  const img = usePreview(t);
  return (
    <article className="tpl6-card" data-testid={`tpl-${t.id}`}>
      <div className="tpl6-img">
        {img ? <img src={img} alt={`תמונה מקדימה של ${t.name}`} /> : img === null ? <span className="muted small">אין תמונה מקדימה (הדפדפן לא תומך בתלת־ממד)</span> : <span className="muted small"><span className="spin6" aria-hidden="true" /> מכין תמונה מתוך הפרויקט…</span>}
      </div>
      <div className="tpl6-body">
        <strong>{t.name}</strong>
        <span className="small muted">{PROJECT_TYPE_LABELS[t.type]}{t.type === 'site' && t.concept ? ' · תכנון רעיוני בלבד' : ''}</span>
        <p className="small">{t.desc}</p>
        <button className="btn primary sm" onClick={() => onOpen(t)}>{Icons.plus} פרויקט חדש מהתבנית</button>
      </div>
    </article>
  );
}

/** Creates a new project from the template and opens it. Returns its id. */
export function openTemplate(t: Template6): string {
  const st = useStore.getState();
  const names = new Set(st.projects.map((p) => p.name));
  let name = t.name, n = 2;
  while (names.has(name)) name = `${t.name} ${n++}`;
  const p = projectFromTemplate(t, name);
  const id = st.create(t.type, name, () => p);
  toast(`נוצר פרויקט חדש: ${name}`);
  navigate({ name: 'project', id });
  return id;
}

export function TemplatesDialog({ onClose }: { onClose: () => void }) {
  const [group, setGroup] = useState<TemplateGroup>('houses');
  const list = TEMPLATES6.filter((t) => t.group === group);
  return (
    <Dialog title="תבניות והשראה" onClose={onClose}>
      <div className="tpl6" data-testid="templates6">
        <p className="small muted" style={{ margin: 0 }}>
          כל תבנית היא פרויקט אמיתי ומלא שאפשר לשנות ולשמור: קירות, פתחים, חדרים, ריהוט, חומרים, נוף ומצלמות. בחירה בתבנית יוצרת פרויקט חדש, והתבנית עצמה לא משתנה.
          התמונות מצולמות כאן, מתוך הפרויקט עצמו. המידות הן ערכים לדוגמה ללימוד, לא תוכנית מאושרת.
        </p>
        <Seg value={group} onChange={setGroup} options={TEMPLATE_GROUPS.map((g) => ({ v: g.id, label: g.label }))} ariaLabel="סוג התבניות" />
        <div className="tpl6-grid">
          {list.map((t) => <TemplateCard key={t.id} t={t} onOpen={(x) => { onClose(); openTemplate(x); }} />)}
        </div>
      </div>
    </Dialog>
  );
}
