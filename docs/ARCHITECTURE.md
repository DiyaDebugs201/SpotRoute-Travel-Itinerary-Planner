# Architecture

```
React 18 SPA (Vite) ──/api──▶ Express 5 ──▶ MongoDB (Mongoose)
   │  Leaflet + OSM tiles          │──▶ Gemini (optional)            ← AI
   │                               │──▶ Nominatim | Geoapify          ← place search
   │                               │──▶ OSRM | OpenRouteService       ← routes
   │                               │──▶ Overpass (OSM data)           ← attractions, stays
   │                               │──▶ Wikipedia + Commons           ← descriptions, photos + licences
   │                               └──▶ Cloudinary | local disk       ← uploads
```
The browser never talks to a provider except the OSM **tile** server (needs no key). All keys stay in `backend/.env`.

## Backend layers
- `routes/index.js`: every endpoint, with its auth middleware and rate limiter in one place.
- `controllers/`: HTTP only (validate, call a service or model, shape the response). Presenters (`presentSummary`, `presentPreview`, `presentFull`) decide **what each audience may see**; the guest preview is built here, so hidden data never leaves the server.
- `services/`: pure or provider logic. `shape.js` normalises and bounds all incoming itinerary data; `budget.js` is pure money maths; `llm.js` + `demoPlanner.js` are the planner; `storage.js` hides Cloudinary vs disk.
- `services/providers/`: one file per concern, each with a narrow interface and its own timeout, cache and error type (`ProviderError {code, status}`):
  `geocode.js` (Nominatim/Geoapify), `routing.js` (OSRM/ORS), `places.js` (Overpass), `destinationInfo.js` (Wikipedia/Commons), `accommodation.js` (provider registry; only `osm`). Adding a provider means adding one object to a registry or one `if` in a file; no controller changes.
- `models/`: `User`, `Itinerary` (stops, images, place, status, attribution embedded), `Review`, `Expense`, `Place` (geocode + info cache with TTL).

## Data model
- **Itinerary** — creator → User; `activities[]` {id, day, time, endTime, activity, location, lat, lng, cost, category, notes}; `images[]` {url, caption, kind, isCover, day, activityId, uploadedBy}; `place` {name, displayName, lat, lng, country, region, osmId}; `budgetLimit`; `creationMethod` (immutable) ; `aiAssisted` (only false→true); `status`, `completedAt`, `shareActuals`; `shared`; likes/favourites arrays of user ids.
- **Review** — user, itinerary, rating (0.5…5, half steps), comment; unique per (user, itinerary).
- **Expense** — itinerary, `amountMinor` (integer), category, date, description, optional day and activityId.
- **Place** — cache key (geocoder id or `curated:<slug>`), coordinates, `info` (description, photo + author + licence), TTL.
Migration for databases created before this version: `npm run migrate` (additive; adds stop ids, `creationMethod`, `aiAssisted`, `status`, `budgetLimit`, image ids/kinds; safe to run twice).

## Access control
| Audience | Itinerary (public) | Itinerary (private) |
|---|---|---|
| Owner | everything | everything |
| Signed in | full plan, costs, coordinates | 404 |
| Guest | preview: ≤ 2 Day-1 stops, no coordinates/costs/notes, counts only | 404 |
Ownership is checked in the controller on every write, photo, expense and status route, not in the UI. The assistant, day regeneration, routes and stays require a valid token on the server.

## Frontend
- `lib/draft.jsx`: the single in-progress itinerary (sessionStorage). Pure edit helpers; **array order is the user's order**, nothing re-sorts silently.
- `components/Editor.jsx`: the one editor for manual, AI and edit flows. Composes `Timeline` (rows keyed by stable stop id, drag/keyboard reorder, conflict display), `MapPanel`, schedule report and budget bars.
- `components/MapPanel.jsx` + `MapView.jsx`: Leaflet map, numbered markers per day, selection sync, routes by mode from `/api/route`, labelled straight-line **estimates** on failure, current location (in memory only).
- `lib/schedule.js`: pure schedule analysis, shared with the backend tests. Severity: `error` (overlap, invalid time), `warning` (travel time exceeds gap, from a REAL route duration), `info` (estimate-based travel, missing times, order).
- Pages: Landing, Plan (chooser), PlanBuild (manual / AI / edit), Itinerary (gallery, status, tabs, preview gate, reviews), Place and Destination, Explore, Community, Dashboard, Assistant, Auth, Traveller.

## Decisions
- **Geocoding, routing, attractions, descriptions are OpenStreetMap/Wikimedia based** so the project works without paid keys; each is behind a provider seam. The defaults hit public shared servers (documented limits) and are meant for development and demos.
- **No live accommodation prices.** Amadeus Self-Service, the usual free option, has been shut down; Booking/Expedia-style APIs need partner approval. The `osm` provider lists real properties and links out. See README §15.
- **Stop ids** were added so reordering, replacing and photo/expense links survive edits.
- **Ratings are averaged in JS**, not `$avg`, to stay portable across MongoDB-compatible servers.
- **Photos for destinations** come only from Commons with licence data; without a confident match the UI shows the illustrated plate instead of a wrong photo.

## v4 additions
- `backend/services/`: `tokens.js` (hashed one-time secrets), `mailer.js` (smtp | dev | off), `authMail.js` (message text), `google.js` (ID-token verification, test seam), `throttle.js` (per-account failure lock).
- `backend/middleware/`: `auth.js` (token version check, `requireVerified`), `stagingGate.js`.
- `frontend/src/lib/tripPrompt.js` (home-page sentence parser), `components/{GoogleButton,VerifyBanner,AccountSecurity,AccessGate}.jsx`, `pages/AccountPages.jsx`.
- Auth sequence: browser → `/auth/login` → (optional code step) → JWT `{id, tv}`; every protected call: verify signature → load user → compare `tv` with `user.tokenVersion` → (for gated features) check `emailVerified`.
