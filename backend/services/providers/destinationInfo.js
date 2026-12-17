// Destination descriptions and photographs from Wikipedia / Wikimedia Commons.
// Why: they are real, openly licensed, and come with author and licence data we must show next to each photo.
// How a photo is chosen (never a random search hit):
//   1. Wikipedia geosearch near the place's coordinates, pick the nearby article whose title matches the place name.
//   2. Fallback: the article with exactly that title, accepted only if its own coordinates are within 30 km.
//   3. Otherwise no photo: the app shows its drawn plate. We would rather show no photo than a wrong one.
// The result is stored (models/Place.js), so each destination is looked up once, not on every page view.
import { makeThrottle, fetchJson as rawFetch, haversineKm } from './http.js';

// Wikimedia asks API clients to go easy and to identify themselves (PROVIDER_CONTACT goes into the User-Agent).
// So: one request at a time, a gap between them, and a single polite retry if they say "slow down".
const throttle = makeThrottle(Number(process.env.WIKI_GAP_MS ?? 800));
const fetchJson = (url, opts) => throttle(async () => {
  try { return await rawFetch(url, opts); } catch (e) {
    if (e.code !== 'provider_rate_limited') throw e;
    await new Promise((r) => setTimeout(r, (e.retryAfterS || 4) * 1000));
    return rawFetch(url, opts);
  }
});

const api = () => process.env.WIKIPEDIA_API || 'https://en.wikipedia.org/w/api.php';
const commons = () => process.env.COMMONS_API || 'https://commons.wikimedia.org/w/api.php';
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const strip = (html) => String(html || '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;/g, "'").trim();

const q = (params) => `${api()}?${new URLSearchParams({ format: 'json', formatversion: '2', origin: '*', ...params })}`;

// A Wikipedia title counts as "the same place" only when it is the same name once accents, case and a trailing
// "(disambiguation text)" are ignored. Looser matching ("Goa" inside "Goa Velha", or a similar-looking name) can attach
// another place's description and photo, which is worse than showing none.
const titleBase = (t) => norm(String(t || '').replace(/\s*\([^)]*\)\s*$/, ''));
// Wikipedia often titles a town "Name, State" (for example "Gokarna, Karnataka"), so the part before the first comma counts as the name too.
export const sameName = (title, name) => { const b = norm(name); const full = titleBase(title); const head = norm(String(title || '').replace(/\s*\([^)]*\)\s*$/, '').split(',')[0]); return Boolean(b) && (full === b || head === b); };

// A lead image on Wikipedia is sometimes not a photograph of the place at all: a locator map, flag, seal, logo, diagram or a tiny icon.
// Those are rejected (the app then shows its neutral drawn plate instead). Judged by the file name and size only, so this is a safety net,
// not proof the picture is perfect; the author, licence and a link to the Commons page are always shown next to a photo so it can be checked.
const NOT_A_PHOTO = /(^|[\s_.\-(])(map|maps|locator|location|flag|seal|logo|emblem|coat[ _]of[ _]arms|symbol|icon|diagram|chart|plan|signature|banner|collage|montage|stub|blank)([\s_.\-)]|$)|\.(svg|gif|tif|tiff|pdf|ogg|webm)$/i;
export const usablePhoto = ({ file = '', width = 0, height = 0 } = {}) => !NOT_A_PHOTO.test(String(file)) && width >= 640 && height >= 360 && width / height <= 3.2 && width / height >= 0.6;

const wantedNames = (place) => [place.name, ...(Array.isArray(place.aliases) ? place.aliases : [])].filter(Boolean);

async function findTitle(place) {
  const geo = await fetchJson(q({ action: 'query', list: 'geosearch', gscoord: `${place.lat}|${place.lng}`, gsradius: '10000', gslimit: '20' }), { label: 'Wikipedia' });
  const near = geo.query?.geosearch || [];
  const names = wantedNames(place);
  const hit = near.find((g) => names.some((n) => sameName(g.title, n)));
  if (hit) return hit.title;
  // The exact-title route also tries known alternative names (Alleppey is "Alappuzha" on Wikipedia). The title must still match one of our names
  // after redirects, and the article's own coordinates must be within 30 km, so an alias can never pull in a different place.
  for (const n of names) {
    const direct = await fetchJson(q({ action: 'query', titles: n, prop: 'coordinates', redirects: '1' }), { label: 'Wikipedia' });
    const page = direct.query?.pages?.[0];
    const c = page?.coordinates?.[0];
    if (page && !page.missing && c && names.some((m) => sameName(page.title, m)) && haversineKm(place, { lat: c.lat, lng: c.lon }) <= 30) return page.title;
  }
  return null;
}

export async function describePlace(place) {
  const title = await findTitle(place);
  if (!title) return null;
  const d = await fetchJson(q({ action: 'query', titles: title, redirects: '1', prop: 'pageimages|extracts|description|info', piprop: 'thumbnail|name', pithumbsize: '1280', exintro: '1', explaintext: '1', exchars: '700', inprop: 'url' }), { label: 'Wikipedia' });
  const page = d.query?.pages?.[0];
  if (!page || page.missing) return null;
  const info = { title: page.title, description: page.description || '', extract: page.extract || '', pageUrl: page.fullurl || '', source: 'Wikipedia', license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/', historyUrl: `https://en.wikipedia.org/w/index.php?title=${encodeURIComponent(page.title.replace(/ /g, '_'))}&action=history`, excerpted: true, photo: null };
  if (page.thumbnail?.source && page.pageimage && usablePhoto({ file: page.pageimage, width: page.thumbnail.width, height: page.thumbnail.height })) {
    const file = `File:${page.pageimage}`;
    let meta = {};
    try {
      const c = await fetchJson(`${commons()}?${new URLSearchParams({ action: 'query', titles: file, prop: 'imageinfo', iiprop: 'extmetadata|url', format: 'json', formatversion: '2', origin: '*' })}`, { label: 'Wikimedia Commons' });
      meta = c.query?.pages?.[0]?.imageinfo?.[0]?.extmetadata || {};
      info.photo = {
        url: page.thumbnail.source, width: page.thumbnail.width, height: page.thumbnail.height,
        author: strip(meta.Artist?.value).slice(0, 120) || 'Unknown author', license: strip(meta.LicenseShortName?.value) || 'See source',
        licenseUrl: meta.LicenseUrl?.value || '', pageUrl: `https://commons.wikimedia.org/wiki/${encodeURIComponent(file).replace(/%2F/g, '/')}`,
        attributionRequired: meta.AttributionRequired?.value !== 'false', provider: 'Wikimedia Commons',
      };
    } catch {
      // Without licence data we cannot show the photo legally, so we keep the text and drop the image.
      info.photo = null;
    }
  }
  return info;
}
