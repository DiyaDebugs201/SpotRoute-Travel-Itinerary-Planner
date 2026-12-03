// Entry to planning: two honest paths that produce the same kind of itinerary.
import { Link, useNavigate } from 'react-router-dom';
import { PencilRuler, Sparkles, ArrowRight } from 'lucide-react';
import { useDraft, blankItinerary } from '../lib/draft.jsx';

export default function Plan() {
  const { draft, setDraft } = useDraft();
  const nav = useNavigate();
  const manual = () => { setDraft(blankItinerary(), { fresh: true }); nav('/plan/manual'); };
  return (
    <div className="page">
      <header className="page-head">
        <h1 className="h-page">How do you want to plan?</h1>
        <p className="lede">Both ways end in the same editor: a day-by-day plan with a map, routes, budget and schedule checks. You can switch at any time.</p>
      </header>
      <div className="choose">
        <button type="button" className="choice" onClick={manual}>
          <PencilRuler size={28} aria-hidden="true" />
          <h2>Plan it myself</h2>
          <p>Start from a blank itinerary. Add days and stops, search real places, set times and costs. Your plan carries no AI label.</p>
          <span className="choice-go">Start a blank itinerary <ArrowRight size={16} aria-hidden="true" /></span>
        </button>
        <Link to="/plan/ai" className="choice choice-ai">
          <Sparkles size={28} aria-hidden="true" />
          <h2>Generate with AI</h2>
          <p>Tell us where, how long, your budget and what you like. We draft a plan you can edit freely. It is marked “AI-assisted”.</p>
          <span className="choice-go">Set up the AI planner <ArrowRight size={16} aria-hidden="true" /></span>
        </Link>
      </div>
      {draft && (
        <p className="resume muted">You have an unsaved draft, “{draft.title || draft.destination || 'Untitled trip'}”. <Link className="link" to={draft.creationMethod === 'ai' ? '/plan/ai' : '/plan/manual'}>Continue it</Link></p>
      )}
    </div>
  );
}
