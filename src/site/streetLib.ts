// 6.1: what the sidewalks of a street and the middle of a roundabout are made of. A street keeps the number of its choice.

import { richFinish, type FinishLike } from '../materials/finish';

export const SIDEWALKS: { label: string; finish: FinishLike }[] = [
  { label: 'אבנים משתלבות אפורות', finish: richFinish('pavers', '#b6b2a8') },
  { label: 'אבנים משתלבות בגוון חול', finish: richFinish('pavers') },
  { label: 'אבנים משתלבות אדומות', finish: richFinish('pavers', '#a9705a') },
  { label: 'מרצפות בטון', finish: richFinish('paving-concrete') },
  { label: 'ריצוף אבן', finish: richFinish('paving-stone') },
];
export const ISLANDS: { label: string; finish: FinishLike }[] = [
  { label: 'דשא', finish: richFinish('grass-natural') },
  { label: 'צמחי כיסוי', finish: richFinish('groundcover') },
  { label: 'חלוקי נחל', finish: richFinish('pebbles') },
  { label: 'ריצוף אבן', finish: richFinish('paving-stone') },
];
const pick = (list: { finish: FinishLike }[], k: number) => (list[Math.round(k)] ?? list[0]).finish;
export const sidewalkPaving = (k: number) => pick(SIDEWALKS, k);
export const islandCover = (k: number) => pick(ISLANDS, k);
