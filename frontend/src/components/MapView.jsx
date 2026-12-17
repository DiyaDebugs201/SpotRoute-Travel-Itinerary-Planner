// Leaflet + OpenStreetMap tiles (no API key). Numbered markers follow the order of stops within each day.
// `routes` is { [day]: { geometry: [[lat,lng],...], kind: 'route' | 'estimate' } }. Real routes are solid, straight-line estimates are dashed.
// Keep the OSM attribution: it is required by the tile licence.
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const pin = (n, active, selected) =>
  L.divIcon({ className: `pin ${active ? 'is-active' : 'is-dim'} ${selected ? 'is-selected' : ''}`, html: `<span>${n}</span>`, iconSize: [28, 28], iconAnchor: [14, 14] });
const meIcon = L.divIcon({ className: 'pin-me', html: '<span></span>', iconSize: [18, 18], iconAnchor: [9, 9] });

export default function MapView({ activities = [], activeDay = 0, selected = -1, onPick, className = '', height = 420, routes = {}, me = null, meRoute = null, fitKey = '', lines = true }) {
  const el = useRef(null);
  const map = useRef(null);
  const layer = useRef(null);
  const markers = useRef(new Map());
  const pick = useRef(onPick);
  pick.current = onPick;

  useEffect(() => {
    map.current = L.map(el.current, { scrollWheelZoom: false }).setView([21, 78], 4);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, referrerPolicy: 'strict-origin-when-cross-origin', attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    const t = setTimeout(() => map.current?.invalidateSize(), 200);
    const ro = new ResizeObserver(() => map.current?.invalidateSize());
    ro.observe(el.current);
    return () => { clearTimeout(t); ro.disconnect(); map.current?.remove(); map.current = null; };
  }, []);

  // Redraw markers and lines when the stops, the day filter, routes or the selection change.
  useEffect(() => {
    if (!map.current) return;
    layer.current.clearLayers();
    markers.current = new Map();
    const byDay = new Map();
    activities.forEach((a, index) => {
      if (a.lat == null || a.lng == null) return;
      if (!byDay.has(a.day)) byDay.set(a.day, []);
      byDay.get(a.day).push({ ...a, index });
    });
    byDay.forEach((list, day) => {
      const active = !activeDay || activeDay === day;
      const r = routes[day];
      const pts = r?.geometry?.length ? r.geometry : list.map((a) => [a.lat, a.lng]);
      if (lines && list.length > 1) {
        const real = r?.kind === 'route';
        L.polyline(pts, { color: active ? '#C63D14' : '#5B6470', weight: active ? 4 : 2, opacity: active ? 0.9 : 0.35, dashArray: real ? null : '3 8', lineCap: 'round' }).addTo(layer.current);
      }
      list.forEach((a, i) => {
        const m = L.marker([a.lat, a.lng], { icon: pin(i + 1, active, a.index === selected), keyboard: true, title: `${i + 1}. ${a.activity}`, zIndexOffset: a.index === selected ? 1000 : 0 }).addTo(layer.current);
        m.bindTooltip(`${i + 1}. ${a.activity}`, { direction: 'top', offset: [0, -12] });
        m.on('click', () => pick.current?.(a.index));
        markers.current.set(a.index, m);
      });
    });
    if (meRoute?.geometry?.length) L.polyline(meRoute.geometry, { color: '#0E6370', weight: 4, opacity: 0.9, dashArray: meRoute.kind === 'route' ? null : '3 8' }).addTo(layer.current);
    if (me) L.marker([me.lat, me.lng], { icon: meIcon, title: 'You are here', interactive: false }).addTo(layer.current);
  }, [activities, activeDay, selected, routes, me, meRoute]);

  // Only re-fit the view when the set of stops, day or position changes: not on every selection.
  useEffect(() => {
    if (!map.current) return;
    const pts = activities.filter((a) => a.lat != null && a.lng != null && (!activeDay || a.day === activeDay)).map((a) => [a.lat, a.lng]);
    if (me) pts.push([me.lat, me.lng]);
    if (pts.length) map.current.fitBounds(L.latLngBounds(pts), { padding: [36, 36], maxZoom: 14 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, activeDay, me]);

  return <div ref={el} className={`map ${className}`} style={{ height }} role="application" aria-label="Itinerary map" />;
}
