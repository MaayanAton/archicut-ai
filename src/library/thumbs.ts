// 6.1: the photos of the designs for the library's cards: small files on the site, inside the page in the offline file.

const own = new Map<string, string>();

export function thumbUrl(id: string): string {
  const hit = own.get(id);
  if (hit) return hit;
  const t = typeof document === 'undefined' ? null : document.getElementById(`lib:thumbs/${id}.webp`)?.textContent;
  if (!t) return `${import.meta.env.BASE_URL}library/thumbs/${id}.webp`;
  const url = `data:image/webp;base64,${t}`;
  own.set(id, url);
  return url;
}
