# SpotRoute – deployment guide (preparation only; nothing here has been deployed)

## Required vs optional
| Integration | Required? | Without it |
|---|---|---|
| MongoDB (Atlas) | **Required** | App cannot start |
| `JWT_SECRET` (16+ random chars) | **Required** | Server refuses to start |
| `CLIENT_ORIGIN`, `PUBLIC_API_URL`, `TRUST_PROXY=1` | **Required** in production | CORS blocked / broken image links / wrong rate-limit IPs |
| Gemini key | Optional | Offline demo planner, labelled in the UI |
| Cloudinary | Strongly advised | Photos saved on the server disk, lost on most hosts at redeploy |
| SMTP provider (`MAIL_PROVIDER=smtp`) | Optional, advised | No verification / reset / alert emails; verification is then **not enforced**; forgot-password cannot work |
| Google sign-in (`GOOGLE_CLIENT_ID`) | Optional | No Google button |
| Routing / geocoding / Overpass settings | Optional | Public servers with fair-use limits (`PROVIDER_CONTACT` should be set) |

## 1. MongoDB Atlas
1. Create a cluster (a free M0 works for testing). 2. Database Access → add a user with **read/write on one database only**. 3. Network Access → allow your host's outbound IPs (or `0.0.0.0/0` only if the user is restricted and the password is long; prefer the host's fixed IPs). 4. Copy the connection string into `MONGO_URI` of the **backend** only. Keep production and staging as different databases (ideally different users).
The existing database is still named `roamio`; keep that name for existing data.

## 2. Backend (any Node host: Render, Railway, Fly…)
Root `backend`, build `npm install`, start `npm start` (Node 18+). Environment variables: see `backend/.env.example` (every one is documented there). Minimum:
```
NODE_ENV=production
MONGO_URI=...            JWT_SECRET=<48 random bytes hex>
CLIENT_ORIGIN=https://your-frontend       PUBLIC_API_URL=https://your-api
TRUST_PROXY=1            PROVIDER_CONTACT=you@example.com
```
Health check path: `/api/health`. Use HTTPS only (hosts provide it); HSTS is sent by the server. Logs: stdout; they contain no passwords/tokens. Run `npm run migrate` once only if you have older data.

## 3. Frontend (Vercel/Netlify/Render static)
Root `frontend`, build `npm run build`, publish `dist`. Set `VITE_API_URL=https://your-api` (no trailing slash). SPA rewrites are in `vercel.json` and `public/_redirects`. If you add a Content-Security-Policy to the frontend host, allow `https://accounts.google.com` (script, frame, connect) when Google sign-in is on.

## 4. Google sign-in (Google Cloud Console)
1. console.cloud.google.com → create/select a project → **APIs & Services → OAuth consent screen**: External, app name SpotRoute, support email; scopes `openid`, `email`, `profile` only. While in "Testing", add tester Gmail addresses (up to 100).
2. **Credentials → Create credentials → OAuth client ID → Web application**.
3. **Authorized JavaScript origins**: `http://localhost:5173` (dev) and your deployed frontend origin, e.g. `https://spotroute-staging.example.com`. No redirect URI is needed for this button flow (it returns an ID token, not a redirect).
4. Copy the **Client ID** into `GOOGLE_CLIENT_ID` in the **backend** environment. There is no client secret to store. Restart the backend; the Google button appears automatically (`GET /api/auth/config`).
5. What the server does: verifies the token's signature, `aud` (your client ID), issuer and expiry with `google-auth-library`; accepts only an email Google marks verified; links to an existing account with the same email, or creates one.

## 5. Email (SMTP)
Pick any provider that gives SMTP credentials (e.g. Brevo, Mailgun, SendGrid, Amazon SES, or a Gmail/Workspace app password for a small test). Set `MAIL_PROVIDER=smtp`, `SMTP_HOST`, `SMTP_PORT` (587 + `SMTP_SECURE=false`, or 465 + `true`), `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`, `CLIENT_URL`. For real inboxes set up SPF/DKIM for the sender domain or mail will land in spam. **Delivery has not been tested with a real provider.** First check: sign up with your own address and confirm the email arrives and the link works.

## 6. Cloudinary
Create a free account, copy `CLOUDINARY_URL` (or the three separate values) into the backend environment.

## 7. Verification policy
With a mail provider configured, AI planning (generate, regenerate day, assistant, review insights), publishing a trip and writing a review need a confirmed email. Browsing, manual trips, saving and budgets do not. Google accounts count as confirmed. Override with `REQUIRE_VERIFIED_EMAIL=true|false`. Existing accounts created before this version are treated as unconfirmed and can confirm from the banner; nothing is deleted or locked.

## 8. Pre-launch checklist
- [ ] `JWT_SECRET` is long and random, differs from staging
- [ ] `CLIENT_ORIGIN` is the exact frontend origin; browser console shows no CORS errors
- [ ] Atlas user can reach only its own database; IP allow-list reviewed
- [ ] `STAGING_ACCESS_CODE` is **empty** in production
- [ ] Sign up, confirm email, log in, forgot password, generate a trip, upload a photo, publish
- [ ] `npm audit --omit=dev` in `backend/` is clean; frontend advisories reviewed (SECURITY.md §5)
- [ ] Backups: Atlas snapshots enabled for production
