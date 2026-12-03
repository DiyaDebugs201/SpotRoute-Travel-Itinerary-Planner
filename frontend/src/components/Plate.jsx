// A "plate" is a destination image. If the slug is listed in lib/photos.js (and the file exists in public/destinations/) the photo is shown;
// otherwise a landscape drawn from the destination's tone stands in for it (flat layered ridges,
// no gradients). Drop real photographs into frontend/public/destinations/ to replace them.
import { useMemo, useState } from 'react';
import { PHOTOS } from '../lib/photos.js';

const mix = (a, b, t) => {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `#${pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
};

const rng = (seed) => {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
};

const ridge = (r, base, amp, steps = 8) => {
  const pts = Array.from({ length: steps + 1 }, (_, i) => [(i / steps) * 400, base + (r() - 0.5) * amp * 2]);
  let d = `M0 300 L${pts[0][0]} ${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const mx = (x0 + x1) / 2;
    d += ` Q${x0 + (x1 - x0) * 0.25} ${y0.toFixed(1)} ${mx} ${((y0 + y1) / 2).toFixed(1)} T${x1} ${y1.toFixed(1)}`;
  }
  return `${d} L400 300 Z`;
};

export default function Plate({ slug = '', name = '', tone = '#2F8F9D', ratio = '4 / 3', className = '', children, photo = true, src = '', credit = null }) {
  const [loaded, setLoaded] = useState(false);
  const art = useMemo(() => {
    const r = rng(slug || name || 'spotroute');
    const layers = [0.12, 0.3, 0.5, 0.72].map((t, i) => ({ d: ridge(r, 150 + i * 42, 20 + (3 - i) * 7 + r() * 10), fill: mix(tone, '#14363B', t) }));
    return { sky: mix(tone, '#F6F8F4', 0.82), sun: mix(tone, '#F6F8F4', 0.45), sx: 70 + r() * 260, sy: 62 + r() * 46, sr: 22 + r() * 26, layers };
  }, [slug, name, tone]);

  return (
    <div className={`plate ${className}`} style={{ aspectRatio: ratio }}>
      <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <rect width="400" height="300" fill={art.sky} />
        <circle cx={art.sx} cy={art.sy} r={art.sr} fill={art.sun} />
        {art.layers.map((l, i) => <path key={i} d={l.d} fill={l.fill} />)}
      </svg>
      {photo && (src || PHOTOS.has(slug)) && (
        <img
          src={src || `/destinations/${slug}.jpg`}
          alt={name ? `${name}` : ''}
          loading="lazy"
          className={loaded ? 'is-loaded' : ''}
          onLoad={() => setLoaded(true)}
          onError={(e) => { e.currentTarget.style.display = 'none'; }}
        />
      )}
      {credit && <span className="plate-credit">Photo: {credit.pageUrl ? <a href={credit.pageUrl} target="_blank" rel="noreferrer noopener">{credit.author}</a> : credit.author}, {credit.license}</span>}
      {children}
    </div>
  );
}
