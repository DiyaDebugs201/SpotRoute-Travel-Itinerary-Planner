import { useEffect, useState } from 'react';
import { api } from './api.js';

export const money = (n, currency = 'INR') => {
  const v = Math.round(Number(n) || 0);
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en', { style: 'currency', currency, maximumFractionDigits: 0 }).format(v);
  } catch { return `${currency} ${v}`; }
};

// Category colours are chart/graphic colours from the palette (see DESIGN.md), never text colours.
export const CATEGORIES = {
  sightseeing: { label: 'Sightseeing', color: '#14363B' },
  culture: { label: 'Culture', color: '#17797B' },
  food: { label: 'Food', color: '#C81B45' },
  nature: { label: 'Nature', color: '#6F8528' },
  adventure: { label: 'Adventure', color: '#B8642E' },
  relaxation: { label: 'Relaxation', color: '#5F8FC4' },
  shopping: { label: 'Shopping', color: '#C9A15B' },
  transport: { label: 'Transport', color: '#4F6663' },
  stay: { label: 'Stay', color: '#8A9FB4' },
};

export const INTERESTS = ['culture', 'food', 'nature', 'beach', 'adventure', 'heritage', 'relaxation', 'shopping'];

// Chooses white or Fjord text for a given background by computed contrast (used for place accents).
export const readableOn = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // Fjord (#14363B) has relative luminance 0.0311. Pick whichever gives the higher contrast.
  return 1.05 / (L + 0.05) >= (L + 0.05) / (0.0311 + 0.05) ? '#FFFFFF' : '#14363B';
};

export const placeStyle = (tone) => (tone ? { '--place': tone, '--place-ink': readableOn(tone) } : undefined);

export const groupByDay = (activities, days) => {
  const out = Array.from({ length: days }, (_, i) => ({ day: i + 1, items: [] }));
  activities.forEach((a, index) => { if (out[a.day - 1]) out[a.day - 1].items.push({ ...a, index }); });
  return out;
};

export const timeAgo = (iso) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 86400 * 30) return `${Math.round(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

export const initials = (name = '') => name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?';

// Cached destination list shared by Landing, Explore and Plan.
let cache = null;
export function useDestinations() {
  const [list, setList] = useState(cache || []);
  const [loading, setLoading] = useState(!cache);
  useEffect(() => {
    if (cache) return;
    api('/destinations').then((d) => { cache = d; setList(d); }).catch(() => {}).finally(() => setLoading(false));
  }, []);
  return { list, loading };
}
export const toneFor = (list, slugOrName = '') => list.find((d) => d.slug === slugOrName || d.name.toLowerCase() === String(slugOrName).toLowerCase())?.tone;

export const BUDGET_LABELS = { accommodation: 'Accommodation', food: 'Food', transport: 'Transportation', sightseeing: 'Sightseeing', adventure: 'Adventure & activities', shopping: 'Shopping', other: 'Other' };
export const BUDGET_COLORS = { accommodation: '#8A9FB4', food: '#C81B45', transport: '#4F6663', sightseeing: '#14363B', adventure: '#B8642E', shopping: '#C9A15B', other: '#6F8528' };
export const km = (m) => (m >= 1000 ? `${(m / 1000).toFixed(m >= 10000 ? 0 : 1)} km` : `${Math.round(m)} m`);
export const dur = (s) => { const m = Math.max(1, Math.round(s / 60)); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim() : `${m} min`; };
export const nextPath = (loc) => `${loc.pathname}${loc.search || ''}`;
export const STATUS = { upcoming: 'Upcoming', in_progress: 'In progress', completed: 'Completed' };
