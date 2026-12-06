// Offline planner used when no GEMINI_API_KEY is set. It is deliberately simple: it builds
// itineraries from the curated spots in data/destinations.js so the whole app can be run and
// demonstrated without an API key. It only knows the curated destinations.
import { destinations, findByName } from '../data/destinations.js';

const PER_DAY = { relaxed: 2, balanced: 3, packed: 4 };
const START = { relaxed: [10, 0], balanced: [9, 0], packed: [8, 0] };
const INTEREST_MAP = {
  food: ['food', 'shopping'], culture: ['culture', 'sightseeing'], nature: ['nature', 'adventure'],
  beach: ['relaxation', 'nature'], adventure: ['adventure', 'nature'], heritage: ['culture', 'sightseeing'],
  relaxation: ['relaxation'], shopping: ['shopping', 'food'],
};

const fmt = (mins) => `${String(Math.floor(mins / 60) % 24).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

export const knownNames = () => destinations.map((d) => d.name);

export const demoGenerate = (input) => {
  const dest = findByName(input.destination);
  if (!dest && Array.isArray(input.pois) && input.pois.length) return demoFromPois(input);
  if (!dest) {
    const err = new Error(`Demo mode only knows ${knownNames().join(', ')}. Add GEMINI_API_KEY to plan anywhere else.`);
    err.status = 422;
    throw err;
  }
  const wanted = new Set(input.interests.flatMap((i) => INTEREST_MAP[i.toLowerCase()] || [i.toLowerCase()]));
  const ranked = [...dest.spots].sort((a, b) => Number(wanted.has(b.category)) - Number(wanted.has(a.category)));
  const perDay = PER_DAY[input.pace];
  const dayRate = dest.budget[input.budgetLevel];
  const activities = [];

  const used = new Set();
  const lunch = (day, time) => ({
    day, time, activity: `Lunch in ${dest.name}`, location: dest.name, lat: null, lng: null,
    cost: Math.round(dayRate * 0.18) * input.travellers, category: 'food', notes: 'Ask locally for the regional thali or the day\'s catch.',
  });

  for (let day = 1; day <= input.days; day++) {
    let t = START[input.pace][0] * 60 + START[input.pace][1];
    let ate = false;
    const todays = ranked.filter((s) => !used.has(s.name)).slice(0, perDay);
    for (const spot of todays) {
      if (!ate && t >= 12 * 60 + 15) { activities.push(lunch(day, fmt(t))); t += 60; ate = true; }
      used.add(spot.name);
      activities.push({
        day, time: fmt(t), activity: spot.name, location: `${spot.name}, ${dest.name}`,
        lat: spot.lat, lng: spot.lng, cost: spot.cost * input.travellers, category: spot.category, notes: spot.blurb,
      });
      t += spot.minutes + 45; // visit plus travel buffer
    }
    if (!ate) activities.push(lunch(day, fmt(Math.max(t, 13 * 60 + 30))));
    if (todays.length === 0) {
      // The curated guide has run out of new places: say so instead of repeating stops.
      activities.push({ day, time: '09:30', activity: 'Free day to revisit a favourite', location: dest.name, lat: null, lng: null, cost: 0, category: 'relaxation', notes: 'Demo mode has no more curated places for this destination. With a GEMINI_API_KEY the planner fills every day.' });
    }
    // A stay/transport allowance anchors each day, so the total is fully itemised.
    activities.push({
      day, time: '20:00', activity: 'Stay and local transport', location: dest.name, lat: null, lng: null,
      cost: Math.round(dayRate * 0.35) * input.travellers, category: 'stay', notes: 'Estimate for one night\'s stay plus autos or taxis.',
    });
  }

  return {
    title: `${input.days} ${input.days === 1 ? 'day' : 'days'} in ${dest.name}`,
    description: `${dest.tagline} A ${input.pace} ${input.days}-day plan for ${input.travellers} on a ${input.budgetLevel} budget.`,
    destination: dest.name,
    days: input.days,
    budgetLevel: input.budgetLevel,
    currency: 'INR',
    travellers: input.travellers,
    interests: input.interests,
    tags: dest.tags,
    tips: dest.tips,
    activities,
    estimatedBudget: activities.reduce((s, a) => s + a.cost, 0),
  };
};

export const demoRegenerateDay = (itinerary, day) => {
  const dest = findByName(itinerary.destination);
  if (!dest) {
    const err = new Error('Demo mode cannot regenerate days for this destination. Add GEMINI_API_KEY.');
    err.status = 422;
    throw err;
  }
  const used = new Set(itinerary.activities.filter((a) => a.day !== day).map((a) => a.activity));
  const pool = dest.spots.filter((s) => !used.has(s.name)).sort(() => Math.random() - 0.5).slice(0, 3);
  let t = 9 * 60;
  return pool.map((s) => {
    const a = { day, time: fmt(t), activity: s.name, location: `${s.name}, ${dest.name}`, lat: s.lat, lng: s.lng, cost: s.cost * (itinerary.travellers || 1), category: s.category, notes: s.blurb };
    t += s.minutes + 45;
    return a;
  });
};

// Small rule-based assistant for demo mode. It understands the requests the app suggests
// (relax a day, add a meal, cut cost, swap a busy stop) plus "remove X" and "add <place>".
// Anything open-ended needs the LLM.
const MEALS = { breakfast: ['08:30', 'Breakfast'], lunch: ['13:00', 'Lunch'], dinner: ['19:30', 'Dinner'], cafe: ['16:30', 'Coffee break'], coffee: ['16:30', 'Coffee break'], sunset: ['17:45', 'Sunset viewpoint'] };
const isStop = (a) => a.category !== 'stay' && a.category !== 'food';

export const demoAssistant = (message, itinerary) => {
  const m = message.toLowerCase();
  const dest = findByName(itinerary.destination);
  const acts = itinerary.activities;
  const dayIn = (text) => {
    const n = Number(text.match(/\bday\s*(\d{1,2})\b/)?.[1]);
    return n >= 1 && n <= itinerary.days ? n : null;
  };
  const find = (text) => acts.findIndex((a) => a.activity.toLowerCase().split(/\W+/).some((w) => w.length > 3 && text.includes(w)));
  const none = (reply) => ({ reply, changes: [] });

  // 1. Relax a day: drop its last real stop when it has three or more.
  if (/\b(relax|relaxed|slower|slow down|lighter|less busy|too busy|rushed)\b/.test(m)) {
    const day = dayIn(m);
    if (!day) return none('Which day should be more relaxed? Say, for example, "Make day 2 more relaxed".');
    const stops = acts.map((a, index) => ({ a, index })).filter(({ a }) => a.day === day && isStop(a));
    if (stops.length < 2) return none(`Day ${day} only has ${stops.length} main stop${stops.length === 1 ? '' : 's'}, so there is little to take out.`);
    const last = stops[stops.length - 1];
    return { reply: `Day ${day} has ${stops.length} main stops. I can drop the last one, "${last.a.activity}", to leave more breathing room.`, changes: [{ op: 'remove', index: last.index, reason: 'Fewer stops makes the day slower.' }] };
  }

  // 2. Cut cost: reduce the three biggest line items by 20% (or the percentage asked for).
  if (/\b(cost|cheap|cheaper|budget|save money|expensive|spend less|cut)\b/.test(m) && !/\b(remove|delete|drop|skip|add)\b/.test(m)) {
    const pct = Math.min(60, Math.max(5, Number(m.match(/(\d{1,2})\s*%/)?.[1]) || 20));
    const top = acts.map((a, index) => ({ a, index })).filter(({ a }) => a.cost >= 200).sort((x, y) => y.a.cost - x.a.cost).slice(0, 3);
    if (!top.length) return none('Nothing in this plan costs enough to trim.');
    const changes = top.map(({ a, index }) => ({ op: 'update', index, activity: { ...a, cost: Math.round(a.cost * (1 - pct / 100)) }, reason: `Aim for about ${pct}% less.` }));
    const saved = top.reduce((sum, { a }) => sum + (a.cost - Math.round(a.cost * (1 - pct / 100))), 0);
    return { reply: `I can trim the ${top.length} biggest costs by about ${pct}%, saving roughly ${itinerary.currency || 'INR'} ${saved.toLocaleString('en-IN')}. Cheaper stays and local transport are the usual levers.`, changes };
  }

  // 3. Swap the busiest stop for something quieter (an unused relaxation or nature spot).
  if (/\b(swap|replace|change)\b/.test(m) && /\b(busy|busiest|crowded|quieter|quiet)\b/.test(m) && dest) {
    const busy = acts.map((a, index) => ({ a, index })).filter(({ a }) => ['sightseeing', 'adventure', 'culture', 'shopping'].includes(a.category)).sort((x, y) => y.a.cost - x.a.cost)[0];
    const used = new Set(acts.map((a) => a.activity));
    const spot = dest.spots.find((s) => !used.has(s.name) && ['relaxation', 'nature'].includes(s.category));
    if (!busy) return none('I could not find a busy stop to swap.');
    if (!spot) {
      // Every curated place is already in the plan, so offer unstructured time instead of inventing a venue.
      return {
        reply: `"${busy.a.activity}" is the priciest sightseeing stop and the guide has no unused quieter place left. I can swap it for free time, which also keeps the day flexible.`,
        changes: [{ op: 'update', index: busy.index, activity: { ...busy.a, activity: 'Unhurried time: walk, chai, rest', location: dest.name, lat: null, lng: null, cost: 0, category: 'relaxation', notes: 'Left open on purpose. Wander near where you are staying.' }, reason: 'Quieter and free.' }],
      };
    }
    return {
      reply: `"${busy.a.activity}" is the priciest sightseeing stop. I can swap it for ${spot.name}, which is quieter.`,
      changes: [{ op: 'update', index: busy.index, activity: { ...busy.a, activity: spot.name, location: `${spot.name}, ${dest.name}`, lat: spot.lat, lng: spot.lng, cost: spot.cost * (itinerary.travellers || 1), category: spot.category, notes: spot.blurb }, reason: 'Quieter, outdoors, usually cheaper.' }],
    };
  }

  // 4. Remove a stop by name.
  if (/\b(remove|delete|drop|skip)\b/.test(m)) {
    const i = find(m);
    if (i >= 0) return { reply: `I can drop "${acts[i].activity}" from day ${acts[i].day}.`, changes: [{ op: 'remove', index: i, reason: 'You asked to remove it.' }] };
    return none('I could not match that to a stop. Use a word from the stop name, for example "remove the fort".');
  }

  // 5. Add a meal, coffee or sunset on a day, or a curated spot by name.
  const meal = Object.keys(MEALS).find((k) => m.includes(k));
  if (/\b(add|include|find|suggest|need|want)\b/.test(m) && meal) {
    const [time, label] = MEALS[meal];
    const day = dayIn(m) || (itinerary.days === 1 ? 1 : null);
    if (!day) return none(`Which day should I add ${label.toLowerCase()} to? For example: "add ${meal} on day 2".`);
    const rate = dest?.budget?.[itinerary.budgetLevel] || 1500;
    const share = meal === 'sunset' ? 0 : meal === 'cafe' || meal === 'coffee' ? 0.05 : 0.2;
    const category = meal === 'sunset' ? 'nature' : 'food';
    return {
      reply: `I can add ${label.toLowerCase()} on day ${day} at ${time}. Ask locally for a well-reviewed spot near your last stop.`,
      changes: [{ op: 'add', activity: { day, time, activity: `${label} in ${itinerary.destination}`, location: itinerary.destination, lat: null, lng: null, cost: Math.round(rate * share) * (itinerary.travellers || 1), category, notes: 'Pick a place near where you will be at that time.' }, reason: `Nothing is planned for ${label.toLowerCase()} on day ${day}.` }],
    };
  }
  if (/\b(add|include|visit)\b/.test(m) && dest) {
    const spot = dest.spots.find((s) => s.name.toLowerCase().split(/\W+/).some((w) => w.length > 3 && m.includes(w)));
    if (spot) {
      const load = Array.from({ length: itinerary.days }, (_, d) => acts.filter((a) => a.day === d + 1).length);
      const day = dayIn(m) || load.indexOf(Math.min(...load)) + 1;
      return {
        reply: `I can add ${spot.name} to day ${day}.`,
        changes: [{ op: 'add', activity: { day, time: '16:00', activity: spot.name, location: `${spot.name}, ${dest.name}`, lat: spot.lat, lng: spot.lng, cost: spot.cost * (itinerary.travellers || 1), category: spot.category, notes: spot.blurb }, reason: `Added to day ${day}.` }],
      };
    }
  }
  return none('Demo mode understands: "make day 2 more relaxed", "add dinner on day 1", "cut the cost by 20%", "swap the busiest stop for something quieter", "remove the fort" and "add <a place from the guide>". Add a GEMINI_API_KEY for open-ended edits.');
};

// Demo plan for a destination we have no curated guide for. Stops are REAL places returned by OpenStreetMap near the
// searched location, ordered by notability then distance. Costs are not known, so they are 0 and the notes say so:
// we do not invent prices. (Gemini mode estimates costs.)
const demoFromPois = (input) => {
  const perDay = PER_DAY[input.pace];
  const wanted = new Set(input.interests.flatMap((i) => INTEREST_MAP[i.toLowerCase()] || [i.toLowerCase()]));
  const ranked = [...input.pois].sort((a, b) => Number(wanted.has(b.category)) - Number(wanted.has(a.category)) || Number(b.notable) - Number(a.notable) || a.distanceKm - b.distanceKm);
  const activities = [];
  let i = 0;
  for (let day = 1; day <= input.days; day++) {
    let t = START[input.pace][0] * 60 + START[input.pace][1];
    const todays = ranked.slice(i, i + perDay);
    i += perDay;
    for (const p of todays) {
      activities.push({ day, time: fmt(t), endTime: fmt(t + 90), activity: p.name, location: `${p.name}, ${input.destination}`, lat: p.lat, lng: p.lng, cost: 0, category: p.category, notes: `${p.description ? p.description + ' ' : ''}Place from OpenStreetMap. Cost not estimated in demo mode: add your own.`.trim() });
      t += 90 + 60;
    }
    if (!todays.length) activities.push({ day, time: '09:30', endTime: '', activity: 'Free day to explore', location: input.destination, lat: null, lng: null, cost: 0, category: 'relaxation', notes: 'No more nearby places found in OpenStreetMap for this day.' });
  }
  return {
    title: `${input.days} ${input.days === 1 ? 'day' : 'days'} in ${input.destination}`,
    description: `A ${input.pace} ${input.days}-day plan built from places OpenStreetMap lists near ${input.destination}. Costs are blank for you to fill in.`,
    destination: input.destination, days: input.days, budgetLevel: input.budgetLevel, currency: 'INR', travellers: input.travellers,
    interests: input.interests, tags: [], tips: ['Plan generated in demo mode from OpenStreetMap places. Add a GEMINI_API_KEY for costs, meals and timing advice.'], activities, estimatedBudget: 0,
  };
};
