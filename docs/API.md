# SpotRoute API reference

Base path `/api`. JSON in and out. Errors are `{ "message": "...", "code"?: "..." }` with a meaningful status. `Authorization: Bearer <jwt>` where auth is required.
Legend: **open** = no token needed, **opt** = token optional (changes what you receive), **auth** = token required, **owner** = only the itinerary's creator (others get 404, so private trips do not reveal themselves).

## Auth
| Method | Path | Access | Notes |
|---|---|---|---|
| POST | /auth/signup | open | name, email, password ≥ 8. 409 on duplicate email |
| POST | /auth/login | open | 401 on wrong credentials (same message for unknown user) |
| GET / PATCH | /auth/me | auth | current user / update name |

## Destinations and places
| Method | Path | Access | Notes |
|---|---|---|---|
| GET | /destinations, /destinations/:slug | open | the 10 curated "featured" destinations, plus cached photo (with author + licence) when available |
| GET | /places/search?q= | open, rate limited | geocoder search (Nominatim or Geoapify). q < 3 chars returns `[]` without calling the provider. Also returns matching featured destinations in `curated` |
| GET | /places/at?lat=&lng=&name= | signed in, 30/min | details for one stop: Wikipedia text + OSM facts (address, website, phone, opening hours, stars) if the name matches within 150 m; `{place, info, osm, osmError}` |
| GET | /places/:id | open | place by geocoder id (`n123`, `w45`, `r6`) or `curated:<slug>`; adds Wikipedia description + Commons photo only when a confident, licensed match exists; curated budget and best-time only within 60 km of a featured destination |
| GET | /places/:id/attractions | open | nearby attractions from OpenStreetMap (Overpass). No ratings, photos or prices |

Provider failures return 502/503/504 with `code` (`provider_unavailable`, `provider_timeout`, `provider_not_configured`, ...). They are never replaced with invented data.

## Itineraries
| Method | Path | Access | Notes |
|---|---|---|---|
| GET | /itineraries?q=&destination=&placeId=&status=&sort= | opt | public trips, **summary shape**: counts (`activityCount`, `placeCount`), cover, rating, creator, `aiAssisted`. No stops |
| GET | /itineraries/mine, /saved | auth | own trips (with `status`, `budgetLimit`, `actualTotal`) / bookmarked public trips |
| POST | /itineraries | auth | creates. `creationMethod` ('manual' default, or 'ai'), `shared` and `status` are taken from the body at creation only |
| GET | /itineraries/:id | opt | **owner**: full + `budgetLimit`, `actualTotal`. **Signed in, public trip**: full plan. **Guest, public trip**: server-built preview (`preview:true`, `access:'guest'`, the first Day-1 stop with only day/time/endTime/activity/category, `lockedStops`, ≤ 2 reviews truncated to 140 chars). Private: 404 for everyone but the owner |
| PUT | /itineraries/:id | owner | images, status and attribution are NOT taken from the body. `aiAssisted` can only go false→true |
| DELETE | /itineraries/:id | owner | cascades: reviews, expenses, stored photo files |
| PATCH | /itineraries/:id/share | owner | `{shared}` |
| PATCH | /itineraries/:id/status | owner | `{status: upcoming|in_progress|completed, shareActuals?}`; completing stamps `completedAt`. Never inferred from dates |
| POST | /itineraries/:id/like, /save | auth | toggles; only on visible trips |

## Photos (owner only, max 12 per trip, 5 MB, JPEG/PNG/WebP sniffed by content)
| POST | /itineraries/:id/photos | multipart `image`, optional `caption`, `kind` (cover|experience), `day`, `activityId`. First photo becomes cover. Returns `{images}` |
| PATCH | /itineraries/:id/photos/:photoId | `{isCover?, kind?, caption?, day?, activityId?}` |
| DELETE | /itineraries/:id/photos/:photoId | deletes the file (local or Cloudinary), promotes another cover |
| POST | /uploads | generic authenticated upload returning `{url}` |

## Budget and expenses (owner only)
| GET | /itineraries/:id/budget | planned (by category, by day) vs actual, difference, over/unplanned flags per category, `limit`, `plannedVsLimit`, `actualVsLimit` |
| GET/POST | /itineraries/:id/expenses | `{amount (≤ 2 decimals, > 0), category, date (not future), description ≤ 200, day?, activityId?}`; max 500 per trip. Stored as integer minor units |
| PUT/DELETE | /itineraries/:id/expenses/:expenseId | |
Categories: accommodation, food, transport, sightseeing, adventure, shopping, other. Planned stop categories map onto them (stay→accommodation, culture/nature→sightseeing, relaxation→other, …).

## Reviews
| GET | /itineraries/:id/reviews | opt | guests: ≤ 2, truncated |
| POST | /reviews | auth | `{itineraryId, rating 0.5–5 in 0.5 steps, comment}`; 409 duplicate; own trips refused; public trips only |
| PUT/DELETE | /reviews/:id | author | |
| GET | /reviews/mine | auth | |

## Maps (auth, rate limited)
| GET | /map/status | open | which routing provider is configured |
| POST | /route | auth | `{mode: walking|driving|cycling, points:[{lat,lng}] (2–25), fromCurrentLocation?}` → `{geometry:[[lat,lng]...], legs:[{distanceM,durationS}], totalDistanceM, totalDurationS}`. Current-location requests are never cached or stored |
| GET | /stays?lat&lng&radius&types&checkIn&checkOut&guests&rooms&refLat&refLng&budgetMax&name | auth | real OSM listings. Every result has `priceStatus:'not_available'`, `availability:'unchecked'`; response has `ignoredFilters` (budget) and `externalSearch` deep links |

## AI
| GET | /ai/status | open | `{provider: 'gemini'|'demo', model}` |
| POST | /ai/generate | opt, IP rate limited | destination, days, budgetLevel, pace, travellers, interests, travelStyle, accommodation, food, constraints, startDate, place, notes. Demo mode: curated destinations, or real OSM attractions for other places (cost 0) |
| POST | /ai/regenerate-day | auth | `{itinerary, day, instruction?}` |
| POST | /ai/assistant | auth | `{message, itinerary, history}` → `{reply, changes:[{op:add|remove|update, index?, activity}]}`. Proposals only; nothing is saved by this call |
| POST | /ai/review-insights | auth | summary of ≥ 2 reviews |

## Users
| GET | /users/me/stats | auth | counts by status, planned vs actual totals, recent activity (private/deleted items excluded) |
| GET | /users/:id | open | public profile: public trips only |

## Notes added in the SpotRoute update
- `GET /places/search`: each result has `match` (`exact` | `close` | `different`); the response has `exactMatch`. Results are sorted exact, close, different.
- `GET /places/:id/attractions` and the stays search: `stale: true` and `savedMinutesAgo` appear when a saved result is returned because providers failed or timed out.
- Guest `GET /itineraries/:id` preview: one stop (`day, time, endTime, activity, category`), no `estimatedBudget`, `place`, counts or notes; `lockedStops` is the number hidden.
- `POST /ai/assistant`: replies may include `notes` (changes rejected or moved by the server, e.g. a meal moved to a free slot) and `needsScope` (a bulk removal waiting for the user to say which day). Adds must name a valid day. `meta` reports the model that actually answered and a `fallback` flag.
- `GET /users/me/stats`: planned budget is the sum of stop costs.


## Authentication endpoints (v4)
All JSON. `Authorization: Bearer <token>` where "auth" is shown. Error bodies are `{message, code?}`.

| Method & path | Auth | Purpose |
|---|---|---|
| GET `/auth/config` | – | `{google, googleClientId?, email, requireVerifiedEmail}` (public values only) |
| POST `/auth/signup` | – | `{name,email,password}` → `201 {token,user,verification}`; 409 duplicate; 400 weak/invalid |
| POST `/auth/login` | – | `{email,password}` → `{token,user}` or `{mfaRequired:true,challenge}`; generic 401; 429 after repeated failures |
| POST `/auth/login/verify-code` | challenge | `{challenge,code}` → `{token,user}` |
| POST `/auth/login/resend-code` | challenge | always `200` |
| POST `/auth/google` | – | `{credential}` (Google ID token) → `{token,user}` |
| POST `/auth/verify-email` | – | `{token}` → `{user}`; single use |
| POST `/auth/resend-verification` | auth | 200 / 429 (wait) / 503 (no email set up) |
| POST `/auth/forgot-password` | – | `{email}` → identical `200` for any input |
| POST `/auth/reset-password` | – | `{token,password}`; single use; ends other sessions |
| POST `/auth/change-password` | auth | `{currentPassword,newPassword}` → new `token` |
| POST `/auth/mfa` | auth | `{enable,password}` toggles emailed sign-in codes |
| GET/PATCH `/auth/me` | auth | profile; PATCH accepts only `name,bio,homeCity` |

Changed: `POST /ai/generate` now requires auth (401 otherwise). Verified email (403 `email_not_verified`) is required for `/ai/generate`, `/ai/regenerate-day`, `/ai/assistant`, `/ai/review-insights`, `POST /reviews`, and publishing (`shared:true` on create, `PATCH /itineraries/:id/share`) when `GET /auth/config` says `requireVerifiedEmail`. With `STAGING_ACCESS_CODE` set every `/api` call except `/api/health` needs header `X-Access-Code` (403 `staging_locked`). `GET /dev/outbox` exists only when `MAIL_PROVIDER=dev` outside production.
