# Browser tests (Playwright)

`e2e-v3.cjs` is the current end-to-end suite: 73 checks per viewport covering the whole app (guest preview, login redirects, reviews, map/routes/location, stays, manual builder, conflicts, reorder, gallery, budget, lifecycle, dashboard, destination page, AI generation + sticky label, assistant Apply, overflow check, console and failed-request check). Screenshots go to `./shots` (or `SHOTS=`); results JSON is written next to them.

Setup: `npm i -D playwright && npx playwright install chromium`.
1. Start MongoDB (or a compatible server), the backend (`AI_RATE_LIMIT=500 GEO_RATE_LIMIT=500 ROUTE_RATE_LIMIT=500`), build the frontend and run `npx vite preview --port 4173` with `VITE_API_TARGET` pointing at the API.
2. Offline? Start `node tools/mock-providers/server.js` and point `NOMINATIM_URL`, `OVERPASS_URL`, `WIKIPEDIA_API`, `COMMONS_API` and `OSRM_ROUTE_URL_*` (ending `/route/v1/driving`) at it. **It is a simulator with invented data** (photos are labelled MOCK). With internet, skip it and the suite exercises the real services (assertions about the mock place "Udupi" still hold, but photo credit text will differ, so adjust the two "Mock Author" checks).
3. `BASE=http://127.0.0.1:4173 node tools/browser-tests/e2e-v3.cjs desktop` and `... mobile`.
It creates throw-away users and stubs OSM tile requests.

The older `e2e-ui*.cjs` and `qa.cjs` scripts targeted the pre-v3 plan page and were removed.

`capture-docs.cjs` takes the documentation screenshots from the running app (see README section 29a): `SHOTS=../../docs/screenshots node capture-docs.cjs desktop|mobile`.
