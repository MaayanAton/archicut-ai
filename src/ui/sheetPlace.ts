// 6.1: where a drawing lies on a submission sheet after it became larger or smaller.

interface Size { w: number; h: number }

/** It keeps its middle, and stays within the frame as long as it fits in there (mm of the sheet; x and y are its upper left corner). */
export function keepMiddle(at: { x: number; y: number }, was: Size, now: Size, area: { x: number; y: number } & Size): { x: number; y: number } {
  const side = (p: number, a: number, b: number, from: number, room: number) => Math.round((b > room ? from + (room - b) / 2 : Math.max(from, Math.min(p + (a - b) / 2, from + room - b))) * 2) / 2;
  return { x: side(at.x, was.w, now.w, area.x, area.w), y: side(at.y, was.h, now.h, area.y, area.h) };
}
