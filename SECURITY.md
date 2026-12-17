# SpotRoute – security and privacy review

Scope: what was checked, what was found, what was fixed, and what is still a risk. This is an engineering review with automated tests, **not** a penetration test or a guarantee. Nothing was tested against a live deployment, a real Google account or a real email provider.

## 1. What a visitor can see in the browser
Anyone can open developer tools and read: the compiled JavaScript, every API URL the app calls, every response they are allowed to receive, and `localStorage` / `sessionStorage` of their own browser.
- **There are no secrets in the frontend.** Only `VITE_API_URL` (a public address) is read there; anything starting with `VITE_` is public by design. The Google *client ID* is public by design and is served by `GET /api/auth/config`.
- **MongoDB, JWT secret, Gemini key, SMTP credentials, Cloudinary secret** exist only in `backend/.env` / hosting environment variables. The browser never receives them.
- The sign-in token is kept in `localStorage` (key `roamio.token`). Trade-off: any script running on our own pages (XSS) could read it. Mitigations: React escapes output, the API serves JSON only, no `dangerouslySetInnerHTML`, tokens last 7 days and are cancelled by password change/reset. An HttpOnly-cookie design would be stronger and is listed under remaining risks.
- Verification and reset links contain a one-time token in the address; the pages remove it from the address bar immediately and the site sends `Referrer-Policy: no-referrer`.

## 2. Data stored, and who can see it
| Data | Where | Who can read it |
|---|---|---|
| Name, email, bcrypt password hash, bio, home city | `users` | Owner sees name/email/bio/city. Others see only name, bio, home city on a public profile. Never the email or hash. |
| Google account id (`sub`) | `users.googleId` | Server only |
| Email-verified flag; hashed verify / reset / sign-in-code tokens + expiries | `users` | Server only (`select:false`); only SHA-256 hashes are stored |
| Known-device fingerprints | `users.knownDevices` | Server only; HMAC hashes, no raw IP or browser string; max 10 |
| Itineraries (stops, notes, costs, photos) | `itineraries` | Owner always. Published trips: signed-in members see the full plan; visitors see one stop. Budget limit and expenses are owner-only. |
| Expenses | `expenses` | Owner only (an explicit "share actuals" option exposes a total on completed trips) |
| Reviews | `reviews` | Public on published trips (visitors see a shortened first few) |
| Place lookups (name, coordinates, cached Wikipedia text) | `places` | Public data |
| Photos | Cloudinary or `/uploads` | Anyone with the image URL (URLs are unguessable but not access-controlled) |

Logs never contain passwords, tokens, reset links or codes. Mail logs show only a masked address and subject.

## 3. What was tested (automated, in this repository)
- `npm run test:auth` (20 tests): signup/login rules, enumeration-safe answers, per-account lockout, bad/expired/forged tokens (including `alg=none`), verification (single use, expiry, resend limit), forgot/reset (generic answer, single use, expiry, old sessions ended), change password, Google (mocked verifier), MFA codes (wrong/expired/reused/attempt limit), new-device alerts, mass-assignment, an anonymous-access matrix of 35 endpoints, headers.
- `npm run test:security` (10 tests): cross-user access (read/edit/delete/publish/like/save/expenses/photos/reviews on someone else's private trip), data exposure in responses, malformed ids / operators / bad JSON / 2 MB body / script text, uploads (SVG, script-as-PNG, GIF, oversized, traversal names), CORS and headers, AI and login rate limits, orphan cleanup, staging gate.
- Existing suites unchanged in intent: unit, API e2e, and two browser suites.

## 4. Findings and fixes
| # | Finding | Severity | Status |
|---|---|---|---|
| 1 | `POST /ai/generate` worked without an account (cost + abuse path) | High | **Fixed**: requires login server-side; 401 for visitors, bad/expired tokens, deleted users. Tests updated to log in, plus new 401 tests. |
| 2 | No HTTP security headers | Medium | **Fixed**: `helmet` (nosniff, frame-ancestors none, CSP `default-src 'none'`, no referrer, HSTS over HTTPS); `X-Powered-By` removed |
| 3 | Login only limited per IP; one account could be attacked from many IPs | Medium | **Fixed**: 8 failures per email address (also for unknown emails) → 15-minute pause + per-IP limits |
| 4 | Sessions could not be revoked (password change did nothing to old tokens) | Medium | **Fixed**: token version; reset/change signs out every other session |
| 5 | Pre-registration hijack: attacker registers victim's email, victim later uses Google | Medium | **Fixed**: linking Google to a never-verified password account deletes that password and its sessions |
| 6 | Only a minimum password length | Low | **Fixed**: 8–128 chars, short deny-list, not equal to email |
| 7 | Frontend `react-router` advisories (open redirect, ReDoS; 2 high) | Medium | **Fixed** by upgrading to v7.18.7; the `?next=` redirect is also restricted to same-site paths without backslashes |
| 8 | Photo "matching" could display a locator map/flag as a destination photo | Low | **Fixed** (filter + aliases) |
| 9 | Cross-user access (IDOR) | – | **No defects found**; ownership is enforced in the query (`createdBy`), non-owners get 404 |
| 10 | NoSQL operator injection | – | **No defect found**: Express 5 query parsing is flat; bodies are type-coerced |

## 5. Remaining risks (be aware before real users)
1. **Signup reveals whether an email is registered** (409). Needed for the form to say so; slowed by rate limits. Not true for login or forgot-password.
2. **Rate limits are in memory.** They reset on restart and are per server instance. Fine for one instance; use a shared store (Redis) before scaling out.
3. **JWT in `localStorage`** (see §1). Moving to HttpOnly, SameSite cookies + CSRF protection is the strongest upgrade.
4. **Dev-server advisories** (`vite`/`esbuild`, 1 high + 1 moderate in `npm audit`): affect `npm run dev` only, not the production bundle. Fix needs a Vite major upgrade, left out to avoid unverified breakage. Do not expose `npm run dev` to the internet.
5. **Uploaded photo URLs are public** to anyone who has the link.
6. **Email-code MFA depends on email delivery.** If the mail provider is down, those accounts cannot sign in until it recovers (password reset also needs email).
7. **Google sign-in skips the email code step** (Google's own protections apply).
8. **No CAPTCHA** on signup; bots can create accounts (rate-limited per IP).
9. **Email delivery, Google verification, Gemini, Wikipedia, OSM providers have not been exercised live.** See `README.md` §29/§32 for the exact labels.
10. Staging gate is one shared passphrase, not per-person access.
