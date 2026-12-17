// CONTRACT SIMULATOR, NOT A REAL SERVICE.
// Emulates the response SHAPES of Nominatim, Overpass, OSRM, Wikipedia and Wikimedia Commons so the app's provider code and UI
// can be exercised offline (CI, sandboxes without internet). Data here is invented test data: never ship it, and never read
// its output as evidence that the real services work. Run: node tools/mock-providers/server.js  (port 5099)
import http from 'node:http';
const PORT = Number(process.env.MOCK_PORT || 5099);

const PLACES = [
  { id: 1001, name: 'Udupi', lat: 13.3409, lon: 74.7421, state: 'Karnataka', type: 'city', title: 'Udupi' },
  { id: 1002, name: 'Gokarna', lat: 14.5479, lon: 74.3188, state: 'Karnataka', type: 'town', title: 'Gokarna, Karnataka' },
  { id: 1003, name: 'Nowhereville', lat: 40.1, lon: -100.2, state: 'Nebraska', type: 'village', title: null },
];
const POIS = [
  ['Sri Krishna Temple', 13.3419, 74.7467, { tourism: 'attraction', historic: 'temple', wikipedia: 'en:Udupi Sri Krishna Matha' }],
  ['Malpe Beach', 13.3547, 74.7019, { natural: 'beach', wikidata: 'Q1' }],
  ['St Mary’s Island viewpoint', 13.3790, 74.6760, { tourism: 'viewpoint' }],
  ['Anantheshwara Temple', 13.3401, 74.7440, { historic: 'temple' }],
  ['Kodavoor Fort ruins', 13.3920, 74.7100, { historic: 'ruins' }],
];
const STAYS = [
  ['Hotel Mock Residency', 13.3430, 74.7450, { tourism: 'hotel', stars: '3', 'addr:street': 'Test Road', 'addr:city': 'Udupi', internet_access: 'wlan' }],
  ['Test Homestay', 13.3300, 74.7300, { tourism: 'guest_house', website: 'https://example.invalid/homestay' }],
  ['Mock Hostel', 13.3500, 74.7500, { tourism: 'hostel' }],
];
const json = (res, body, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }); res.end(JSON.stringify(body)); };
const nom = (p) => ({ osm_type: 'node', osm_id: p.id, lat: String(p.lat), lon: String(p.lon), name: p.name, display_name: `${p.name}, ${p.state}, India`, addresstype: p.type, type: p.type, importance: 0.6, address: { country: 'India', state: p.state } });
const SPEED = { driving: 30, walking: 4.5, cycling: 14 };
const hav = (a, b) => { const r = (d) => d * Math.PI / 180; const x = Math.sin(r(b[0] - a[0]) / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(r(b[1] - a[1]) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };

let delay = 0; // POST /__delay/<ms> makes every answer slow; /__fail/<n> makes the next n routing calls fail (to test error states)
let failRoutes = 0;
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const go = () => {
    const p = u.pathname;
    if (p.startsWith('/__delay/')) { delay = Number(p.split('/')[2]) || 0; return json(res, { delay }); }
    if (p.startsWith('/__fail/')) { failRoutes = Number(p.split('/')[2]) || 0; return json(res, { failRoutes }); }
    if (p === '/nominatim/search') { const q = (u.searchParams.get('q') || '').toLowerCase(); return json(res, PLACES.filter((x) => x.name.toLowerCase().includes(q) || q.includes(x.name.toLowerCase())).map(nom)); }
    if (p === '/nominatim/lookup') { const id = Number((u.searchParams.get('osm_ids') || '').slice(1)); return json(res, PLACES.filter((x) => x.id === id).map(nom)); }
    if (p === '/overpass') {
      let body = ''; req.on('data', (c) => { body += c; });
      return req.on('end', () => {
        const q = decodeURIComponent(body);
        const stays = /hotel|guest_house|hostel/.test(q) && !/attraction/.test(q);
        const rows = (stays ? STAYS : POIS).map(([name, lat, lon, tags], i) => ({ type: 'node', id: (stays ? 2000 : 3000) + i, lat, lon, tags: { name, ...tags } }));
        json(res, { elements: rows });
      });
    }
    const m = /^\/osrm\/(driving|walking|cycling)\/route\/v1\/driving\/(.+)$/.exec(p);
    if (m) {
      if (failRoutes > 0) { failRoutes--; return json(res, { code: 'Error', message: 'simulated failure' }, 500); }
      const pts = m[2].split(';').map((s) => s.split(',').map(Number)).map(([lng, lat]) => [lat, lng]);
      const legs = []; const coords = [];
      pts.forEach((pt, i) => {
        if (i === 0) { coords.push([pt[1], pt[0]]); return; }
        const d = hav(pts[i - 1], pt) * 1.3; legs.push({ distance: d * 1000, duration: (d / SPEED[m[1]]) * 3600 });
        for (let s = 1; s <= 8; s++) { const t = s / 8; coords.push([pts[i - 1][1] + (pt[1] - pts[i - 1][1]) * t + Math.sin(t * 3) * 0.0004, pts[i - 1][0] + (pt[0] - pts[i - 1][0]) * t]); }
      });
      return json(res, { code: 'Ok', routes: [{ legs, geometry: { type: 'LineString', coordinates: coords }, distance: legs.reduce((s, l) => s + l.distance, 0), duration: legs.reduce((s, l) => s + l.duration, 0) }] });
    }
    if (p === '/wiki/w/api.php') {
      const q = u.searchParams;
      if (q.get('list') === 'geosearch') { const [la, lo] = q.get('gscoord').split('|').map(Number); return json(res, { query: { geosearch: PLACES.filter((x) => x.title && hav([la, lo], [x.lat, x.lon]) < 10).map((x) => ({ title: x.title, lat: x.lat, lon: x.lon })) } }); }
      const pl = PLACES.find((x) => x.title && x.title === q.get('titles'));
      if (q.get('prop') === 'coordinates') return json(res, { query: { pages: [pl ? { title: pl.title, coordinates: [{ lat: pl.lat, lon: pl.lon }] } : { title: q.get('titles'), missing: true }] } });
      if (!pl) return json(res, { query: { pages: [{ title: q.get('titles'), missing: true }] } });
      return json(res, { query: { pages: [{ title: pl.title, description: 'City in Karnataka (mock)', extract: `${pl.name} is a MOCK description used only by the contract simulator. It is not real Wikipedia text.`, fullurl: 'https://example.invalid/wiki', thumbnail: { source: `http://127.0.0.1:${PORT}/img/${pl.name}.svg`, width: 1280, height: 800 }, pageimage: `${pl.name} view.jpg` }] } });
    }
    if (p === '/commons/w/api.php') return json(res, { query: { pages: [{ imageinfo: [{ extmetadata: { Artist: { value: '<a href="#">Mock Author</a>' }, LicenseShortName: { value: 'CC BY-SA 4.0' }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0/' }, AttributionRequired: { value: 'true' } } }] }] } });
    if (p.startsWith('/img/')) { res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Access-Control-Allow-Origin': '*' }); return res.end(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 800"><rect width="1280" height="800" fill="#7fa7a0"/><path d="M0 560 L300 380 L520 520 L800 300 L1280 540 V800 H0Z" fill="#14363B"/><text x="40" y="90" font-size="60" fill="#fff" font-family="sans-serif">MOCK PHOTO ${decodeURIComponent(p.slice(5))}</text></svg>`); }
    json(res, { message: 'not found' }, 404);
  };
  delay ? setTimeout(go, delay) : go();
}).listen(PORT, '127.0.0.1', () => console.log('Mock providers (SIMULATED) on :' + PORT));
