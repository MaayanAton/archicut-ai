// 6.1: unpacks a picture of clouds away from the page: two grey pictures, one above the other (opacity, light), become
// one texture of two bytes per pixel with the horizon in the first row.
const self_ = self as unknown as { onmessage: ((e: MessageEvent<{ data: ArrayBuffer; w: number }>) => void) | null; postMessage(m: unknown, t?: Transferable[]): void };
self_.onmessage = async (e) => {
  try {
    const { data, w } = e.data, h = w >> 2, bmp = await createImageBitmap(new Blob([data], { type: 'image/webp' }), w === 4096 ? {} : { resizeWidth: w, resizeHeight: h * 2, resizeQuality: 'medium' });
    const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true })!, out = new Uint8Array(w * h * 2);
    for (let k = 0; k < 2; k++) {
      g.drawImage(bmp, 0, -h * k);
      const p = g.getImageData(0, 0, w, h).data;
      for (let y = 0; y < h; y++) for (let x = 0, a = (h - 1 - y) * w * 4, b = y * w * 2 + k; x < w; x++, a += 4, b += 2) out[b] = p[a];
    }
    bmp.close();
    self_.postMessage({ out, w, h }, [out.buffer]);
  } catch (x) { self_.postMessage({ error: String(x) }); }
};
