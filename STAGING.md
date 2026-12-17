# SpotRoute – staging for remote testing (Bengaluru)

Goal: your sister opens a link on her phone or laptop and tests. She installs nothing and never sees the code. **Nothing has been deployed by me; this is the prepared plan.**

## Recommended approach
A hosted staging copy, separate from anything real:
- **Database**: its own Atlas database `spotroute_staging` with its own database user (not your dev or production data).
- **Backend**: one small web service from the `backend` folder (e.g. Render), environment as below.
- **Frontend**: one static site from the `frontend` folder (same provider or Netlify/Vercel).
- **Access control**: the app shows an access-code screen until the tester types `STAGING_ACCESS_CODE` (every API call is refused without it, so the URL alone is useless). Send the code through a different channel from the link. Staging also sends `noindex`.
- **Why not a tunnel from your laptop?** It dies when your laptop sleeps, exposes your machine, and needs your dev database.
Free tiers may sleep when idle (first load can take about a minute) and their limits change; check the provider's current terms.

## Setup (about 30 minutes)
1. Atlas: new DB user limited to `spotroute_staging`; connection string ends with `/spotroute_staging`.
2. Backend env (all in the host's dashboard, not in Git):
```
NODE_ENV=production
MONGO_URI=mongodb+srv://<stagingUser>:<pw>@<cluster>/spotroute_staging?retryWrites=true&w=majority
JWT_SECRET=<new random value, different from production>
CLIENT_ORIGIN=https://<staging-frontend>      PUBLIC_API_URL=https://<staging-api>
TRUST_PROXY=1     PROVIDER_CONTACT=you@example.com
STAGING_ACCESS_CODE=<a phrase you invent>
GEMINI_API_KEY=<optional>   (cap spend in Google AI Studio)
MAIL_PROVIDER=smtp + SMTP_*  (optional; without it verification is not enforced)
CLOUDINARY_URL=<optional, use a separate folder/account>
```
3. Frontend: `VITE_API_URL=https://<staging-api>`.
4. Google (optional): add the staging frontend origin under Authorized JavaScript origins; while the consent screen is in Testing mode add your sister's Gmail as a test user.
5. Open the site yourself first: enter the code, sign up, generate one trip.

## Test data and cleanup
Everything she creates lives only in `spotroute_staging`. To wipe it: `cd backend && MONGO_URI="<staging uri>" npm run purge:test -- --yes` (the script refuses any database whose name lacks "staging" or "test"). Delete Cloudinary test images in its dashboard. Afterwards delete the staging services and Atlas user.

## What to send your sister
Link, the access code (separately), and the checklist below. Ask her to note device, browser, what she did, what she expected, what happened, and a screenshot.

## Tester checklist (tick as you go)
**Account** – [ ] Sign up with email  [ ] Confirm email from the message (if email is on)  [ ] Log out, log in  [ ] Wrong password shows a clear message  [ ] "Forgot password" email arrives and the link works once  [ ] Google sign-in (if on)
**Home page** – [ ] Type "3 days trip to Coorg with friends": the form opens pre-filled, nothing is generated until you press the button  [ ] Empty box shows a hint
**Trips** – [ ] AI trip for a place you know  [ ] Do the stops make sense for that place?  [ ] Edit a stop, move it, delete one, save  [ ] Create a manual trip  [ ] Regenerate one day  [ ] Ask the assistant a question
**Maps** – [ ] Stops appear on the map  [ ] Route/distances look right  [ ] "Nearby places" loads (may fail if public map servers are down; the message should say so)
**Budget** – [ ] Add expenses  [ ] Totals and planned vs actual look right
**Sharing** – [ ] Publish a trip, open it logged out (should show a short preview)  [ ] Unpublish  [ ] Like, save, review someone else's trip
**Photos** – [ ] Upload a photo; a large file and a non-image file are refused politely
**Explore** – [ ] Do the destination pictures match the place?
**Mobile** – [ ] Everything above on a phone: nothing cut off, buttons easy to tap, no sideways scrolling
**Look and feel** – [ ] Nothing keeps moving by itself  [ ] Animations feel helpful, not distracting
