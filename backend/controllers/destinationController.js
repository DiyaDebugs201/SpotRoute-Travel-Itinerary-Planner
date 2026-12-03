import { destinations, bySlug } from '../data/destinations.js';

const summary = ({ spots, ...d }) => ({ ...d, spotCount: spots.length });

export const list = (req, res) => {
  const q = String(req.query.q || '').toLowerCase().trim();
  const tag = String(req.query.tag || '').toLowerCase();
  const out = destinations.filter(
    (d) =>
      (!q || [d.name, d.region, d.country, d.tagline, ...d.tags].some((s) => s.toLowerCase().includes(q))) &&
      (!tag || d.tags.includes(tag))
  );
  res.json(out.map(summary));
};

export const one = (req, res) => {
  const d = bySlug(req.params.slug);
  if (!d) return res.status(404).json({ message: 'Destination not found.' });
  res.json(d);
};
