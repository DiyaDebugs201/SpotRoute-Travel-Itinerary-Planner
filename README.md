# SpotRoute

A full-stack travel itinerary planner built with the MERN stack. Plan a trip by hand or let AI draft it, see it on a real map with routes, track your budget, and share it with the community.

> AI proposes, the traveller decides. Every AI suggestion is shown as a diff and only applied when you approve it.

## Features

- **Manual or AI planning** in one shared editor (Gemini-powered, with a rule-based fallback when no API key is set)
- **AI assistant** that suggests edits to a saved itinerary, which you review and apply
- **Interactive map** with numbered stops, walking/driving/cycling routes, and per-leg distance and time
- **Schedule checks** that flag overlaps and unrealistic travel times
- **Budget tracking** with planned vs actual spending per category and per day
- **Photo gallery** with carousel and lightbox
- **Community** with public trips, half-star reviews, and a privacy-safe preview for signed-out visitors
- **Destination pages** for any searched place, with nearby attractions and stays from OpenStreetMap
- **Trip lifecycle** (upcoming, in progress, completed) with a wrap-up flow

## Highlights

- **Server-side privacy:** signed-out visitors only receive a trimmed preview from the API. Hidden data is never sent to the client.
- **Honest data:** when a route can't be computed, the map shows a clearly labelled estimate. No accommodation prices are ever invented.
- **Validated AI output:** Gemini returns schema-constrained JSON, and the server checks every proposed edit before it reaches the UI.

## Tech stack

| Layer | Technologies |
|---|---|
| Frontend | React 18, Vite, React Router, Leaflet, motion |
| Backend | Node.js, Express 5, Mongoose, JWT, bcrypt, multer |
| Database | MongoDB (Atlas or local) |
| AI | Google Gemini API |
| Maps and data | OpenStreetMap, Nominatim, Overpass, OSRM / OpenRouteService, Wikipedia |
| Media | Cloudinary (production), local disk (development) |
| Testing | Node test runner, Playwright |

## Getting started

Requires Node 20+ and a MongoDB instance.

```bash
# Install
cd backend  && cp .env.example .env && npm install
cd ../frontend && cp .env.example .env && npm install

# Set MONGO_URI and JWT_SECRET in backend/.env, then run
cd backend  && npm start      # API on :5000
cd frontend && npm run dev    # App on :5173
```

The app works without any other keys, using the demo AI planner, OSM-based search and routing, and local photo storage.

## Environment variables

Only `MONGO_URI` and `JWT_SECRET` are required. The rest are optional.

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY` | Real AI planning and assistant |
| `CLOUDINARY_URL` | Persistent photo storage |
| `PROVIDER_CONTACT` | Contact email required by Nominatim's usage policy |
| `GEOAPIFY_API_KEY`, `ORS_API_KEY` | Production-grade geocoding and routing |

See `backend/.env.example` for the full list.

## Testing

```bash
cd backend
npm test                                         # unit and contract tests
API_URL=http://localhost:5000 npm run test:e2e   # API workflow tests (needs running server)
```

Browser tests with Playwright are in `tools/browser-tests`.

## Limitations

- No live hotel prices or availability (OpenStreetMap has none)
- Public OSM/OSRM servers are for development; use your own or a keyed provider in production
- Gemini plans and costs are estimates, so treat them as drafts
- No password reset or email verification yet

## Roadmap

Priced accommodation provider, transit routing, collaborative editing, weather by date, PWA support, trip PDF export

## Docs

[API](docs/API.md) · [Architecture](docs/ARCHITECTURE.md) · [Design](DESIGN.md)
