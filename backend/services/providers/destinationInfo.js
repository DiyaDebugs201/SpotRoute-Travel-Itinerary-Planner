// Destination descriptions and photographs from Wikipedia / Wikimedia Commons.
// Why: they are real, openly licensed, and come with author and licence data we must show next to each photo.
// How a photo is chosen (never a random search hit):
//   1. Wikipedia geosearch near the place's coordinates, pick the nearby article whose title matches the place name.
//   2. Fallback: the article with exactly that title, accepted only if its own coordinates are within 30 km.
//   3. Otherwise no photo: the app shows its drawn plate. We would rather show no photo than a wrong one.
// The result is stored (models/Place.js), so each destination is looked up once, not on every page view.
import { makeThrottle, fetchJson as rawFetch, haversineKm } from './http.js';

// One request at a time, a gap between them, and a single polite retry if Wikimedia says "slow down".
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

async function findTitle(place) {
  const name = norm(place.name);
  const geo = await fetchJson(q({ action: 'query', list: 'geosearch', gscoord: `${place.lat}|${place.lng}`, gsradius: '10000', gslimit: '20' }), { label: 'Wikipedia' });
  const near = geo.query?.geosearch || [];
  const hit = near.find((g) => norm(g.title) === name) || near.find((g) => norm(g.title).includes(name) || name.includes(norm(g.title)));
  if (hit) return hit.title;
  const direct = await fetchJson(q({ action: 'query', titles: place.name, prop: 'coordinates', redirects: '1' }), { label: 'Wikipedia' });
  const page = direct.query?.pages?.[0];
  const c = page?.coordinates?.[0];
  if (page && !page.missing && c && haversineKm(place, { lat: c.lat, lng: c.lon }) <= 30) return page.title;
  return null;
}

export async function describePlace(place) {
  const title = await findTitle(place);
  if (!title) return null;
  const d = await fetchJson(q({ action: 'query', titles: title, redirects: '1', prop: 'pageimages|extracts|description|info', piprop: 'thumbnail|name', pithumbsize: '1280', exintro: '1', explaintext: '1', exchars: '700', inprop: 'url' }), { label: 'Wikipedia' });
  const page = d.query?.pages?.[0];
  if (!page || page.missing) return null;
  const info = { title: page.title, description: page.description || '', extract: page.extract || '', pageUrl: page.fullurl || '', source: 'Wikipedia', license: 'CC BY-SA 4.0', photo: null };
  if (page.thumbnail?.source && page.pageimage) {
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
