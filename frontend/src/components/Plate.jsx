// A "plate" is a destination image. If the slug is listed in lib/photos.js (and the file exists in public/destinations/) the photo is shown;
// otherwise a topographic sheet (contour lines) drawn from the destination's tone stands in for it. Drop real photographs into frontend/public/destinations/ to replace them.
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

// A closed contour ring around (cx, cy): the radius wobbles with a few seeded sine waves, so every place gets its own terrain.
const ring = (cx, cy, rad, waves) => {
  const N = 90;
  let d = '';
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    const w = waves.reduce((acc, [k, amp, ph]) => acc + amp * Math.sin(k * a + ph), 0);
    const rr = rad * (1 + w);
    d += `${i ? 'L' : 'M'}${(cx + Math.cos(a) * rr * 1.35).toFixed(1)} ${(cy + Math.sin(a) * rr).toFixed(1)}`;
  }
  return `${d}Z`;
};

export default function Plate({ slug = '', name = '', tone = '#2F8F9D', ratio = '4 / 3', className = '', children, photo = true, src = '', credit = null }) {
  const [loaded, setLoaded] = useState(false);
  // Topographic stand-in used when there is no photograph: contour lines drawn from the place's tone.
  const art = useMemo(() => {
    const r = rng(slug || name || 'spotroute');
    const hills = [[60 + r() * 200, 80 + r() * 140], [120 + r() * 200, 80 + r() * 140]];
    const waves = hills.map(() => [[2, 0.05 + r() * 0.05, r() * 6.28], [3, 0.04 + r() * 0.05, r() * 6.28], [5, 0.02 + r() * 0.03, r() * 6.28]]);
    const rings = [];
    hills.forEach(([cx, cy], h) => { for (let k = 1; k <= 8; k++) rings.push({ d: ring(cx, cy, 16 + k * 21 + h * 6, waves[h]), major: k % 4 === 0 }); });
    return { from: mix(tone, '#FFFFFF', 0.45), to: mix(tone, '#17212B', 0.16), line: '#FFFFFF', deep: mix(tone, '#17212B', 0.4), rings, gid: `pg-${(slug || name || 'x').replace(/[^a-z0-9]/gi, '')}` };
  }, [slug, name, tone]);

  return (
    <div className={`plate ${className}`} style={{ aspectRatio: ratio }}>
      <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs><linearGradient id={art.gid} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={art.from} /><stop offset="1" stopColor={art.to} /></linearGradient></defs>
        <rect width="400" height="300" fill={`url(#${art.gid})`} />
        <g className="plate-lines" fill="none" strokeLinejoin="round">
          {art.rings.map((rg, i) => <path key={i} d={rg.d} stroke={rg.major ? art.deep : art.line} strokeWidth={rg.major ? 1.6 : 0.9} opacity={rg.major ? 0.45 : 0.5} />)}
        </g>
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
