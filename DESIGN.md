# SpotRoute design

Direction: **field survey, turned up**. Contour lines instead of stock imagery, warm paper, and a vivid layer on top (`frontend/src/styles/vibrant.css`, loaded last): a dark animated landing stage, soft colour glows in the page background, sunset-gradient primary buttons, colour-coded stat cards and categories. **To return to the quieter paper look, delete the `vibrant.css` import line in `main.jsx`.**

## Tokens (`frontend/src/styles/tokens.css`, the single source of truth)
| Token | Value | Job |
|---|---|---|
| `--paper` | #F6F1E7 | page ground |
| `--surface` | #FFFCF5 | cards, inputs, panels |
| `--paper-2` | #ECE5D4 | sunken areas, hover, map ground |
| `--line` | #D9D0BC | hairlines and borders |
| `--ink` / `--ink-2` | #17212B / #5B6470 | text, default actions / secondary text (5.3:1 on paper) |
| `--route` | #C63D14 | the route, the primary call to action, the current item |
| `--sea` | #0E6370 | links, focus rings, informational marks |
| `--ai` | #4A47B8 | anything produced by or for the AI assistant, and nothing else |
| `--forest`, `--ochre` | #4F7A45, #B9852A | chart colours; ochre is also the star colour |

Type: **Fraunces** (display: headings, ledes, large figures) and **Hanken Grotesk** (interface and body), both self-hosted through @fontsource. Radius 3/6/10. Elevation by tone and 1px borders; only floating things (toasts, drawer) get a shadow.

Each destination page can override `--place` / `--place-ink` from its own tone; ink colour is chosen by luminance so contrast always holds.

## Signature ideas
- **Navigation**: a sticky top bar from 900px up (the current page carries a short route-coloured line), a bottom tab bar below that.
- **Contour plates**: where there is no licensed photograph, a place is represented by a topographic sheet generated from its name and tone, never a drawn landscape or a wrong picture. A real photograph, when one exists, fades in over it with its credit.
- **A route draws itself** (stroke-dashoffset) on the landing page. It is labelled as an illustration, not a sample itinerary.
- **Generating state** is an indeterminate route with a real elapsed timer. No fake progress steps.
- Page transition 220ms fade and 16px pan. All motion is off under `prefers-reduced-motion`.

## Rules
- Vermilion is for routes and the one main action per view. Indigo means AI. Colour is never the only signal.
- No gradients, glass cards, emoji icons, stock hero images, or identical card grids.
- Copy is plain and specific. No "unlock", "seamless", "AI-powered magic".
- The assistant only proposes edits; the user reviews and applies them.

## Pages
Landing, Plan (chooser), PlanBuild (manual / AI form / edit), Assistant, Explore, Destination (featured), Place (any searched place), Itinerary, Community, Traveller, Dashboard, Auth. All share the tokens and the components in `components/`.

## Honest-data visual language
- **Real vs estimated** is shown, not hidden: real routes are solid route-coloured lines; straight-line estimates are *dashed* with an "estimate" tag; estimated budgets carry a dashed "estimate" tag; stays carry dashed "Price: not available" / "Availability: not checked" tags.
- **Conflicts** use three severities on timeline rows: error (route tint and left bar), travel warning (ochre tint and bar), note (line bar). Each has an icon and a text label.
- **AI attribution** is a quiet indigo pill, never a banner. Manual plans have none. The assistant is labelled "SpotRoute AI, powered by Google Gemini" (or "offline demo" when no key is set).
- **Photos** carry a small credit chip (author, licence); the full source credit is in an expandable line.
- **Preview gate**: a signed-out visitor sees one stop and a locked, faded skeleton carrying the sign-in prompt.
- **Place details** open in a drawer (a dialog on phones): Esc closes it and focus returns to the stop.
- Half-star rating input: left half of a star = .5, arrow keys step by .5; display stars are filled exactly to the rating.
- Map: numbered pins per day (number inside the circle), the selected pin turns route-coloured, the current location is a sea-coloured dot.
- Toasts sit below the header on desktop and above the tab bar on phones, so they never cover page actions.

## Vivid layer and motion (`vibrant.css`, `components/Reveal.jsx`)
- **Backgrounds:** fixed warm-paper ground with four soft radial colour glows (amber, coral, lagoon, grape); the landing hero is a midnight stage with three slowly drifting blurred colour blobs and a dot grid; the "How a trip gets made" band is a midnight panel with a pulsing route.
- **Primary action** is the sunset gradient (amber to coral) with dark ink text (6:1 or better); AI actions use a grape gradient with white text.
- **Plates** are vivid gradients of each place's tone with light contour lines that drift slowly; tiles lift on hover with an offset colour shadow.
- **Motion:** sections and cards rise in as they scroll into view (`Reveal`, an IntersectionObserver; content is in the DOM from the start); a colour line flows under the header; buttons lift and shine on hover; map pins drop in; the selected stop pulses; chat bubbles and toasts slide in.
- **Reduced motion:** with `prefers-reduced-motion`, every animation above is switched off and content shows at once.
- Text colours are unchanged by the vivid layer, so contrast rules above still hold.
