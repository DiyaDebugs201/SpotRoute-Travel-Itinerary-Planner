import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import Plate from '../components/Plate.jsx';
import RouteDraw from '../components/RouteDraw.jsx';
import { ItineraryRow, Empty } from '../components/bits.jsx';
import { api } from '../lib/api.js';
import { placeStyle, useDestinations, toneFor } from '../lib/util.js';

const EXAMPLES = ['4 days in Hampi, cycling and ruins', 'A slow weekend in Gokarna on a budget', '3 days in Jaipur for food and forts'];
const RATIOS = ['4 / 5', '1 / 1', '3 / 4', '4 / 3', '1 / 1'];

export default function Landing() {
  const nav = useNavigate();
  const [prompt, setPrompt] = useState('');
  const [hint, setHint] = useState('');
  const [recent, setRecent] = useState(null);
  const { list } = useDestinations();

  useEffect(() => { api('/itineraries?limit=4').then(setRecent).catch(() => setRecent([])); }, []);

  const go = (e) => {
    e.preventDefault();
    const text = prompt.trim();
    if (!text) { setHint('Tell us where you want to go, for example "4 days in Hampi with cycling". Or open the full planning form.'); return; }
    setHint('');
    nav('/plan/ai', { state: { prompt: text } });
  };

  const featured = ['hampi', 'gokarna', 'alleppey', 'leh'].map((s) => list.find((d) => d.slug === s)).filter(Boolean);

  return (
    <>
      <div className="hero-stage">
        <span className="blob blob-a" aria-hidden="true" /><span className="blob blob-b" aria-hidden="true" /><span className="blob blob-c" aria-hidden="true" />
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">AI trip planner on a real map</p>
          <h1>Tell us where.<br />We&rsquo;ll draw the <em>route</em>.</h1>
          <p className="hero-sub">SpotRoute turns a sentence into a day-by-day itinerary on a real map. Edit any stop, ask the assistant to change it, then share it or borrow someone else&rsquo;s.</p>
          <form className="prompt" onSubmit={go}>
            <label htmlFor="prompt">Where to, and what kind of trip?</label>
            <textarea id="prompt" className="input" rows={3} value={prompt} onChange={(e) => { setPrompt(e.target.value); if (hint) setHint(''); }} maxLength={500} aria-describedby={hint ? 'prompt-hint' : undefined} placeholder="4 days in Hampi, cycling and ruins" />
            {hint && <p id="prompt-hint" className="form-error" role="alert" data-testid="prompt-hint">{hint} <Link to="/plan/ai">Open the full form</Link></p>}
            <div className="prompt-row">
              <button className="btn btn-go" type="submit">Plan my trip <ArrowRight size={16} aria-hidden="true" /></button>
              <Link className="link" to="/explore">or browse destinations</Link>
            </div>
            <ul className="examples" aria-label="Examples">
              {EXAMPLES.map((x) => <li key={x}><button type="button" className="chip" onClick={() => setPrompt(x)}>{x}</button></li>)}
            </ul>
          </form>
        </div>
        <figure className="hero-art">
          <Plate slug="hampi" name="Hampi" tone="#C9893A" ratio="4 / 5" photo={false} className="hero-plate">
            <RouteDraw className="hero-route" />
          </Plate>
          <figcaption>Illustration of how SpotRoute draws a route, stop by stop. Not a real itinerary.</figcaption>
        </figure>
      </section>
      </div>

      <section className="band" aria-labelledby="places">
        <div className="band-head">
          <h2 id="places">Places to start from</h2>
          <Link to="/explore" className="link">All destinations <ArrowRight size={14} aria-hidden="true" /></Link>
        </div>
        <ul className="mosaic">
          {featured.map((d, i) => (
            <li key={d.slug} className={`mosaic-${i + 1}`} style={placeStyle(d.tone)}>
              <Link to={`/explore/${d.slug}`} className="tile">
                <Plate slug={d.slug} name={d.name} tone={d.tone} ratio={RATIOS[i]} />
                <span className="tile-name">{d.name}</span>
                <span className="tile-note">{d.region}, {d.country}. {d.bestTime}.</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="band steps" aria-labelledby="how">
        <h2 id="how">How a trip gets made</h2>
        <ol className="route-steps">
          <li><h3>Say what you want</h3><p>A destination, how long, how much you want to spend, and what you like doing. A sentence works.</p></li>
          <li><h3>Fix it on the map</h3><p>Every stop is on a real map. Change a time, swap a place, redo a day, or tell the assistant what feels wrong and review its suggested changes before they apply.</p></li>
          <li><h3>Share it, or take someone else&rsquo;s</h3><p>Publish your plan so other travellers can rate it, or start from an itinerary that someone has already walked.</p></li>
        </ol>
      </section>

      <section className="band" aria-labelledby="recent">
        <div className="band-head">
          <h2 id="recent">From the community</h2>
          <Link to="/community" className="link">See all <ArrowRight size={14} aria-hidden="true" /></Link>
        </div>
        {recent === null ? <p className="muted">Loading…</p> : recent.length === 0 ? (
          <Empty title="No public itineraries yet" action={<Link className="btn" to="/plan">Plan the first one</Link>}>Plan a trip and share it. It will show up here.</Empty>
        ) : (
          <div className="irows">{recent.map((it) => <ItineraryRow key={it.id} it={it} tone={toneFor(list, it.destinationSlug || it.destination)} />)}</div>
        )}
      </section>
    </>
  );
}
