// 6.0: the render studio ("סטודיו להדמיה"): final pictures of the project. 6.1: in two tabs: a picture (PhotoPanel.tsx),
// and a film of the project (FilmPanel.tsx).

import { useState } from 'react';
import { Seg } from '../common';
import { Icons } from '../icons';
import { FilmPanel, type FilmProps } from './FilmPanel';
import { PhotoPanel, type PhotoProps } from './PhotoPanel';

interface Props {
  onClose: () => void;
  /** 6.1: what the pictures need, and what the film needs. */
  photo: PhotoProps; film: FilmProps;
}

export function Studio({ onClose, photo, film }: Props) {
  const [tab, setTab] = useState<'photo' | 'film'>('photo');
  const head = (
    <div className="row studio-head">
      <strong>סטודיו להדמיה</strong>
      <Seg value={tab} options={[{ v: 'photo' as const, label: 'תמונה' }, { v: 'film' as const, label: 'סרטון' }]} onChange={setTab} ariaLabel="תמונה או סרטון" />
      <button className="btn ghost icon sm" onClick={onClose} aria-label="סגירת הסטודיו">{Icons.close}</button>
    </div>
  );
  return tab === 'photo' ? <PhotoPanel {...photo} head={head} /> : <FilmPanel {...film} head={head} />;
}
