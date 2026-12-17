// Reads a free-text trip description ("4 days trip to Hampi with cycling") into planning-form fields.
// Pure function, no network: the destination is only TEXT here. The planning form's place search is what turns it into a real place,
// so a name we cannot match to a place is never presented as a verified destination.
// Only what the sentence actually says is returned. Missing details stay absent (the form shows them as not found).

const NUM_WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const MAX_DAYS = 10;

// Words that end a destination name ("Hampi with cycling" -> "Hampi").
const STOP = new Set(['with', 'for', 'on', 'by', 'during', 'under', 'within', 'below', 'under', 'and', 'but', 'around', 'near', 'from', 'next', 'this', 'in', 'at', 'to', 'where', 'while', 'that', 'which', 'starting', 'between', 'having', 'we', 'i', 'my', 'our', 'me', 'please', 'budget', 'trip', 'tour', 'holiday', 'vacation', 'itinerary', 'plan', 'cycling', 'trekking', 'friends', 'family', 'kids', 'solo', 'couple']);
const FILLER = /^(?:something|anything|somewhere|anywhere|nothing|surprise|ideas?|suggest\w*|a|an|the|my|our|some|one|any|this|that|short|quick|long|nice|relaxed|relaxing|slow|easy|packed|busy|budget|cheap|luxury|day|days|night|nights|weekend|week|trip|tour|holiday|vacation|getaway|visit|visiting|itinerary|plan|planning|going|go|travel|travelling|traveling|\d+(?:-?(?:day|days|d|night|nights))?)$/i;

const STYLE = [
  [/\b(solo|alone|by myself)\b/, 'solo'],
  [/\b(couple|honeymoon|partner|wife|husband|girlfriend|boyfriend|romantic)\b/, 'couple'],
  [/\b(family|kids|children|parents|grandparents)\b/, 'family'],
  [/\b(friends|buddies|group of friends|gang)\b/, 'friends'],
  [/\b(backpack\w*)\b/, 'backpacking'],
];
// Interest chips the form offers, plus cycling.
const INTEREST = [
  [/\b(cycl\w*|bicycl\w*|biking|bike ride)\b/, 'cycling'],
  [/\b(food|foodie|street food|cuisine|eat|eating|restaurants?)\b/, 'food'],
  [/\b(beach\w*|coast\w*|sea ?side)\b/, 'beach'],
  [/\b(heritage|ruins|forts?|palaces?|history|historic\w*|monuments?|temples?)\b/, 'heritage'],
  [/\b(culture|cultural|museums?|art)\b/, 'culture'],
  [/\b(nature|wildlife|forests?|waterfalls?|hills?|scenic|coffee estates?)\b/, 'nature'],
  [/\b(adventure|trek\w*|hik\w*|rafting|camping|paragliding)\b/, 'adventure'],
  [/\b(relaxation|spa|wellness|unwind|peaceful)\b/, 'relaxation'],
  [/\b(shopping|markets?|bazaars?)\b/, 'shopping'],
];

const titleCase = (s) => s.toLowerCase().replace(/(^|[\s'-])([a-z])/g, (_m, p, c) => p + c.toUpperCase());

function findDays(t) {
  let m = t.match(/\b(\d{1,2})\s*-?\s*(?:day|days|d)\b/);
  if (m) return { days: Number(m[1]), why: `${m[1]} days` };
  m = t.match(/\b(\d{1,2})\s*-?\s*(?:night|nights)\b/);
  if (m) return { days: Number(m[1]) + 1, why: `${m[1]} nights read as ${Number(m[1]) + 1} days` };
  m = t.match(/\b(a|an|one|two|three|four|five|six|seven|eight|nine|ten)[\s-]+(?:day|days)\b/);
  if (m) return { days: NUM_WORDS[m[1]], why: `${NUM_WORDS[m[1]]} day${NUM_WORDS[m[1]] > 1 ? 's' : ''}` };
  m = t.match(/\b(\d{1,2}|a|one|two)\s*-?\s*weeks?\b/);
  if (m) { const n = (Number(m[1]) || NUM_WORDS[m[1]] || 1) * 7; return { days: n, why: `${m[0]} read as ${n} days` }; }
  if (/\bweek\s*-?\s*long\b|\ba week\b/.test(t)) return { days: 7, why: 'a week read as 7 days' };
  if (/\bweekend\b/.test(t)) return { days: 2, why: 'weekend read as 2 days' };
  if (/\bday ?trip\b|\bday ?out\b/.test(t)) return { days: 1, why: 'a day trip' };
  return null;
}

function findDestination(raw) {
  // Cut the text at the first clause break that cannot be part of a name, then look for "to/in/at/around <Name>".
  const text = raw.replace(/\s+/g, ' ').trim();
  const re = /\b(?:to|in|at|around|visiting|visit|exploring|explore|towards|for)\s+([A-Za-z][A-Za-z.'’-]*(?:\s+[A-Za-z][A-Za-z.'’-]*){0,3})/gi;
  const candidates = [];
  let m;
  while ((m = re.exec(text))) {
    const words = [];
    for (const w of m[1].split(' ')) {
      if (STOP.has(w.toLowerCase())) break;
      words.push(w);
    }
    // The text after "to" may itself be filler ("a trip to a", "for 3 days"): drop leading fillers.
    while (words.length && FILLER.test(words[0])) words.shift();
    if (words.length) candidates.push({ name: words.join(' ').replace(/[.'’-]+$/, ''), at: m.index, prep: m[0].split(/\s/)[0].toLowerCase() });
  }
  if (!candidates.length) return '';
  // "trip to X" and "in X" beat "for X"; otherwise take the first.
  const best = candidates.find((c) => c.prep !== 'for') || candidates[0];
  return titleCase(best.name);
}

export function parseTripPrompt(input) {
  const raw = String(input || '').trim().slice(0, 500);
  const out = { text: raw, found: [], missing: [] };
  if (!raw) { out.empty = true; return out; }
  const t = raw.toLowerCase();

  let dest = findDestination(raw);
  // A bare place name ("Coorg", "Hampi cycling") with no preposition and no digits.
  if (!dest && !/\d/.test(t)) {
    const words = raw.split(/[\s,]+/).filter((w) => /^[A-Za-z]/.test(w));
    const head = [];
    for (const w of words) { if (STOP.has(w.toLowerCase()) || FILLER.test(w)) break; head.push(w); if (head.length === 3) break; }
    if (head.length && words.length <= 4) dest = titleCase(head.join(' '));
  }
  if (dest) { out.destination = dest; out.found.push(`Destination: ${dest}`); } else out.missing.push('destination');

  const d = findDays(t);
  if (d) {
    out.days = Math.min(MAX_DAYS, Math.max(1, d.days));
    out.found.push(d.days > MAX_DAYS ? `Days: ${out.days} (the planner allows up to ${MAX_DAYS}; you wrote ${d.days})` : `Days: ${out.days}${/read as|weekend/.test(d.why) ? ` (${d.why})` : ''}`);
  } else out.missing.push('days');

  const interests = INTEREST.filter(([re]) => re.test(t)).map(([, v]) => v);
  if (interests.length) { out.interests = interests.slice(0, 5); out.found.push(`Interests: ${out.interests.join(', ')}`); }
  const style = STYLE.find(([re]) => re.test(t));
  if (style) { out.travelStyle = style[1]; out.found.push(`Travelling: ${style[1]}`); }
  if (/\b(slow|relaxed|relaxing|lazy|easy|laid[- ]back|unhurried)\b/.test(t)) { out.pace = 'relaxed'; out.found.push('Pace: slow'); }
  else if (/\b(packed|busy|action[- ]packed|as much as possible|fast[- ]paced)\b/.test(t)) { out.pace = 'packed'; out.found.push('Pace: packed'); }
  if (/\b(luxur\w*|splurge|premium|high[- ]end)\b/.test(t)) { out.budgetLevel = 'luxury'; out.found.push('Spending: splurge'); }
  else if (/\b(budget|cheap|low[- ]cost|economical|student|shoestring|backpack\w*)\b/.test(t)) { out.budgetLevel = 'budget'; out.found.push('Spending: lean'); }
  const people = t.match(/\b(\d{1,2})\s*(?:people|persons|adults|travell?ers|of us|friends|pax)\b/);
  if (people) { out.travellers = Math.min(20, Math.max(1, Number(people[1]))); out.found.push(`Travellers: ${out.travellers}`); }
  const money = t.match(/\b(?:under|below|within|upto|up to|max(?:imum)?|budget of|budget)\s*(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|lakhs?|l)?\b|(?:₹|rs\.?|inr)\s*(\d[\d,]*(?:\.\d+)?)\s*(k|lakhs?|l)?\b/);
  if (money) {
    const n = Number((money[1] || money[3]).replace(/,/g, ''));
    const unit = (money[2] || money[4] || '').toLowerCase();
    const amt = Math.round(unit === 'k' ? n * 1000 : unit.startsWith('l') ? n * 100000 : n);
    // A bare number after "budget" with no currency or unit could be anything (days, people): only trust amounts of 500 or more.
    if (amt >= 500) { out.budgetTotal = amt; out.found.push(`Budget: ₹${amt.toLocaleString('en-IN')}`); }
  }
  return out;
}

// Turns a parse result into planning-form values. Only fields the sentence contained are set; the original sentence is kept in notes
// so nothing the traveller wrote is lost.
export function toFormValues(p) {
  if (!p || p.empty) return {};
  const v = {};
  ['destination', 'days', 'interests', 'travelStyle', 'pace', 'budgetLevel', 'budgetTotal', 'travellers'].forEach((k) => { if (p[k] !== undefined) v[k] = p[k]; });
  v.notes = `From my first sentence: ${p.text}`.slice(0, 600);
  return v;
}
