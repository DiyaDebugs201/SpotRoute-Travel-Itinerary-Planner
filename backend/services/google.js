// Verifies a Google ID token on the server: signature, audience (our client id), issuer and expiry are all checked by google-auth-library.
// The frontend only ever receives the PUBLIC client id; there is no client secret in this flow.
import { OAuth2Client } from 'google-auth-library';

let client = null;
// Test seam: unit tests replace the verifier with a stub (a MOCK). There is deliberately no environment switch that skips verification.
let override = null;
export const setGoogleVerifierForTests = (fn) => { override = fn; };

export const googleConfigured = () => Boolean(process.env.GOOGLE_CLIENT_ID);

export async function verifyGoogleIdToken(idToken) {
  if (override) return override(idToken);
  if (!googleConfigured()) { const e = new Error('Google sign-in is not configured on this server.'); e.status = 503; throw e; }
  client ||= new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
  const ticket = await client.verifyIdToken({ idToken, audience: process.env.GOOGLE_CLIENT_ID });
  const p = ticket.getPayload();
  if (!p || !['accounts.google.com', 'https://accounts.google.com'].includes(p.iss)) throw new Error('bad issuer');
  return { sub: p.sub, email: p.email, emailVerified: p.email_verified === true, name: p.name || '', picture: p.picture || '' };
}
