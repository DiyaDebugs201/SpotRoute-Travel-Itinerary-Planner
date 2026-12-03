// Validation and normalisation for anything that becomes an itinerary: LLM output, demo output,
// and user edits. Nothing from a model or a client is stored without passing through here.
import crypto from 'node:crypto';
import { CATEGORIES, findByName } from '../data/destinations.js';

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v, min, max, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const timeOk = (t) => (/^([01]?\d|2[0-3]):[0-5]\d$/.test(t) ? t.padStart(5, '0') : '');

const newId = () => crypto.randomBytes(5).toString('hex');
const idOk = (v) => typeof v === 'string' && /^[a-z0-9]{6,24}$/i.test(v);

export const BUDGET_LEVELS = ['budget', 'moderate', 'luxury'];

export const normalizeActivity = (a, maxDay = 14) => {
  if (!a || typeof a !== 'object') return null;
  const activity = str(a.activity, 160);
  if (!activity) return null;
  const lat = Number(a.lat);
  const lng = Number(a.lng);
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
  return {
    // Stable id so photos, expenses and routes can point at an activity even after reordering.
    id: idOk(a.id) ? a.id : newId(),
    day: Math.round(num(a.day, 1, maxDay, 1)),
    time: timeOk(str(a.time, 5)),
    endTime: timeOk(str(a.endTime, 5)),
    activity,
    location: str(a.location, 160),
    lat: hasCoords ? lat : null,
    lng: hasCoords ? lng : null,
    cost: Math.round(num(a.cost, 0, 10_000_000, 0)),
    category: CATEGORIES.includes(a.category) ? a.category : 'sightseeing',
    notes: str(a.notes, 400),
  };
};

// Order matters to the user (they can reorder stops), so storage only groups by day and keeps the rest as given.
export const sortActivities = (list) => [...list].sort((a, b) => a.day - b.day);
// AI and demo output is ordered by clock time instead.
export const sortByTime = (list) => [...list].sort((a, b) => a.day - b.day || (a.time || '99:99').localeCompare(b.time || '99:99'));

const validDate = (v) => { if (!v) return undefined; const d = new Date(v); return Number.isNaN(d.getTime()) ? undefined : d; };

export const normalizeItinerary = (raw, fallback = {}) => {
  const days = Math.round(num(raw?.days ?? fallback.days, 1, 14, 1));
  const activities = sortActivities(
    (Array.isArray(raw?.activities) ? raw.activities : []).map((a) => normalizeActivity(a, days)).filter(Boolean)
  ).slice(0, days * 20);
  const destination = str(raw?.destination || fallback.destination, 80);
  const known = findByName(destination);
  const sum = activities.reduce((s, a) => s + a.cost, 0);
  return {
    title: str(raw?.title, 140) || `${days} days in ${destination}`,
    description: str(raw?.description, 1200),
    destination,
    destinationSlug: known?.slug || '',
    place: normalizePlace(raw?.place),
    days,
    budgetLevel: BUDGET_LEVELS.includes(raw?.budgetLevel) ? raw.budgetLevel : fallback.budgetLevel || 'moderate',
    currency: str(raw?.currency || fallback.currency || 'INR', 3).toUpperCase() || 'INR',
    estimatedBudget: Math.round(num(raw?.estimatedBudget, 0, 100_000_000, sum)) || sum,
    travellers: Math.round(num(raw?.travellers ?? fallback.travellers, 1, 20, 1)),
    interests: (Array.isArray(raw?.interests) ? raw.interests : fallback.interests || []).map((t) => str(t, 30)).filter(Boolean).slice(0, 8),
    tags: (Array.isArray(raw?.tags) ? raw.tags : []).map((t) => str(t, 30)).filter(Boolean).slice(0, 8),
    tips: (Array.isArray(raw?.tips) ? raw.tips : []).map((t) => str(t, 300)).filter(Boolean).slice(0, 6),
    activities,
    startDate: validDate(raw?.startDate),
    endDate: validDate(raw?.endDate),
    budgetLimit: Math.round(num(raw?.budgetLimit, 0, 100_000_000, 0)),
    accommodationPrefs: str(raw?.accommodationPrefs, 200),
  };
};

// Input for /api/ai/generate
export const parseGenerateInput = (b = {}) => {
  const destination = str(b.destination, 80);
  if (!destination) return { error: 'Tell us where you want to go.' };
  return {
    value: {
      destination,
      days: Math.round(num(b.days, 1, 10, 3)),
      budgetLevel: BUDGET_LEVELS.includes(b.budgetLevel) ? b.budgetLevel : 'moderate',
      pace: ['relaxed', 'balanced', 'packed'].includes(b.pace) ? b.pace : 'balanced',
      travellers: Math.round(num(b.travellers, 1, 20, 2)),
      interests: (Array.isArray(b.interests) ? b.interests : []).map((t) => str(t, 30)).filter(Boolean).slice(0, 8),
      notes: str(b.notes, 600),
      travelStyle: str(b.travelStyle, 60),
      accommodation: str(b.accommodation, 120),
      food: str(b.food, 120),
      constraints: str(b.constraints, 300),
      startDate: validDate(b.startDate)?.toISOString().slice(0, 10) || '',
      place: normalizePlace(b.place),
    },
  };
};

// A place chosen from destination search: only trusted, bounded fields are kept.
export const normalizePlace = (p) => {
  if (!p || typeof p !== 'object') return null;
  const lat = Number(p.lat), lng = Number(p.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { name: str(p.name, 80), displayName: str(p.displayName, 200), lat, lng, country: str(p.country, 60), region: str(p.region, 80), osmId: str(p.osmId, 40) };
};
