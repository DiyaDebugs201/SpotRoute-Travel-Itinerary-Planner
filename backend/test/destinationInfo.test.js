// Destination photo matching. Unit level: the image filter and alias matching, with Wikipedia replaced by canned replies (MOCKED, no network).
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.WIKI_GAP_MS = '0';
const { usablePhoto, describePlace, sameName } = await import('../services/providers/destinationInfo.js');

test('photo filter rejects maps, flags, logos, vector files and tiny or odd-shaped images', () => {
  const good = { width: 1280, height: 853 };
  assert.ok(usablePhoto({ file: 'Alappuzha backwaters houseboat.jpg', ...good }));
  assert.ok(usablePhoto({ file: 'Virupaksha Temple, Hampi.JPG', ...good }));
  for (const f of ['Alappuzha locator map.png', 'Flag of Kerala.svg', 'Seal of Goa.png', 'Hampi map.jpg', 'Jaipur_logo.png', 'Coat of arms Kyoto.png', 'Kyoto skyline diagram.png', 'Route.gif', 'City collage.jpg', 'Place.svg']) assert.equal(usablePhoto({ file: f, ...good }), false, f);
  assert.equal(usablePhoto({ file: 'ok.jpg', width: 300, height: 200 }), false, 'too small');
  assert.equal(usablePhoto({ file: 'ok.jpg', width: 3000, height: 400 }), false, 'a banner strip');
  assert.equal(usablePhoto({}), false);
});

test('names must match exactly (after accents, case and a bracketed suffix); similar places do not', () => {
  assert.ok(sameName('Alappuzha', 'alappuzha')); assert.ok(sameName('Alappuzha district', 'Alappuzha') === false);
  assert.ok(!sameName('Goa Velha', 'Goa')); assert.ok(!sameName('Alappuzha', 'Alleppey'), 'different spelling is NOT a match by itself');
});

const wiki = (handlers) => {
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = new URL(url); const p = Object.fromEntries(u.searchParams);
    const body = handlers(u, p);
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return () => { globalThis.fetch = real; };
};

test('Alleppey finds the "Alappuzha" article only through the alias, and the photo keeps its licence data', async () => {
  const restore = wiki((u, p) => {
    if (u.hostname.includes('commons')) return { query: { pages: [{ imageinfo: [{ extmetadata: { Artist: { value: '<a>Jane Doe</a>' }, LicenseShortName: { value: 'CC BY-SA 4.0' }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0' } } }] }] } };
    if (p.list === 'geosearch') return { query: { geosearch: [{ title: 'Alappuzha', lat: 9.49, lon: 76.33 }] } };
    if (p.prop === 'pageimages|extracts|description|info') return { query: { pages: [{ title: 'Alappuzha', extract: 'A city in Kerala.', pageimage: 'Alappuzha houseboats.jpg', thumbnail: { source: 'https://upload.example/a.jpg', width: 1280, height: 850 }, fullurl: 'https://en.wikipedia.org/wiki/Alappuzha' }] } };
    return { query: { pages: [{ missing: true, title: p.titles }] } };
  });
  try {
    const without = await describePlace({ name: 'Alleppey', lat: 9.4981, lng: 76.3388 });
    assert.equal(without, null, 'without the alias nothing matches, so no photo is guessed');
    const withAlias = await describePlace({ name: 'Alleppey', lat: 9.4981, lng: 76.3388, aliases: ['Alappuzha'] });
    assert.equal(withAlias.title, 'Alappuzha'); assert.equal(withAlias.photo.author, 'Jane Doe'); assert.equal(withAlias.photo.license, 'CC BY-SA 4.0'); assert.ok(withAlias.photo.pageUrl.includes('commons.wikimedia.org'));
  } finally { restore(); }
});

test('a lead image that is a locator map is dropped: text is kept, no photo is shown', async () => {
  const restore = wiki((u, p) => {
    if (p.list === 'geosearch') return { query: { geosearch: [{ title: 'Hampi', lat: 15.33, lon: 76.46 }] } };
    if (p.prop === 'pageimages|extracts|description|info') return { query: { pages: [{ title: 'Hampi', extract: 'Ruins.', pageimage: 'Hampi locator map.png', thumbnail: { source: 'https://upload.example/m.png', width: 1000, height: 900 } }] } };
    return { query: { pages: [] } };
  });
  try {
    const r = await describePlace({ name: 'Hampi', lat: 15.33, lng: 76.46 });
    assert.equal(r.title, 'Hampi'); assert.equal(r.extract, 'Ruins.'); assert.ok(!r.photo);
  } finally { restore(); }
});

test('an alias cannot pull in a far-away article with the same name', async () => {
  const restore = wiki((u, p) => {
    if (p.list === 'geosearch') return { query: { geosearch: [] } };
    if (p.prop === 'coordinates') return { query: { pages: [{ title: 'Alappuzha', coordinates: [{ lat: 40.0, lon: -3.0 }] }] } };
    return { query: { pages: [] } };
  });
  try { assert.equal(await describePlace({ name: 'Alleppey', lat: 9.4981, lng: 76.3388, aliases: ['Alappuzha'] }), null); } finally { restore(); }
});
