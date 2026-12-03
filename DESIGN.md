# SpotRoute design

Direction: **Field Atlas** (survey-map calm) as the base, with two borrowings:
- from "Place accent": each destination sets `--place` / `--place-ink`, so Hampi feels ochre and Alleppey green. Ink colour is chosen by luminance for contrast.
- from "Ledger": tabular time and cost columns in the itinerary timeline.

## Tokens (`frontend/src/styles/tokens.css`)
Salt #EDF0EC (page), Plate #F6F8F4 (surface), Scree #DDE3DC, Contour #C8D1C9 (lines), Fjord #14363B (ink), Moss #4F6663 (muted),
Flag #C81B45 (routes and the main AI action only), Lagoon #17797B (links), Lichen #6F8528, Dune #C9A15B.
Type: Familjen Grotesk (UI), Newsreader (reading text and italic annotations), self-hosted via @fontsource.
Radius 2/4/8. Elevation by tone, not shadow.

## Signature ideas
- Navigation is a vertical route rail (mobile: bottom bar).
- A route draws itself (stroke-dashoffset) on the landing hero.
- Generating state is an indeterminate route with a real elapsed timer. No fake progress steps.
- Page transition 220ms fade + 16px pan. All motion is off under `prefers-reduced-motion`.

## Rules
- Flag red is for routes and the single main action per view.
- No gradients-on-purple, glass cards, emoji icons, stock hero blobs, or identical card grids.
- Copy is plain and specific. No "unlock", "seamless", "AI-powered magic".
- The assistant only proposes edits; the user reviews and applies them.

## Pages
Landing, Plan (chooser), PlanBuild (manual / AI form / edit), Assistant, Explore, Destination (featured), Place (any searched place), Itinerary, Community, Traveller, Dashboard, Auth: all share tokens and `components/`.

## Honest-data visual language (added in v3)
- **Real vs estimated** is shown, not hidden: real routes are solid Flag-red lines; straight-line estimates are *dashed* with an "estimate" tag; estimated budgets carry a dashed "estimate" tag; stays carry dashed "Price: not available" / "Availability: not checked" tags.
- **Conflicts** use three severities on timeline rows: error (Flag tint + left bar), travel warning (Dune tint + bar), note (Contour bar). Colour is never the only signal: each has an icon and a text label.
- **AI attribution** is a quiet outlined "AI-assisted" pill, never a banner. Manual plans have none.
- **Photos** carry a small credit chip (author, licence) bottom-right; when no licensed photo exists the illustrated Plate is used rather than a wrong picture.
- **Preview gate**: the locked part is a masked, faded skeleton of rows with one Plate card carrying the sign-in prompt.
- **Toasts**: top-right on desktop, above the bottom bar on phones, so they never cover page actions.
- Half-star rating input: left half of a star = .5, arrow keys step by .5.
- Map: numbered pins per day, selected pin enlarges, current location is a Lagoon dot, current-location route is Lagoon.
- Reduced motion: spinners and route-draw stop; nothing essential depends on animation.

