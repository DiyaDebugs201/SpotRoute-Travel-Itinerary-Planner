import { useEffect } from 'react';
import { Routes, Route, useLocation, Navigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import Reveal from './components/Reveal.jsx';
import Rail from './components/Rail.jsx';
import { useAuth } from './lib/auth.jsx';
import Landing from './pages/Landing.jsx';
import Plan from './pages/Plan.jsx';
import PlanBuild from './pages/PlanBuild.jsx';
import Place from './pages/Place.jsx';
import Assistant from './pages/Assistant.jsx';
import Explore from './pages/Explore.jsx';
import Destination from './pages/Destination.jsx';
import Itinerary from './pages/Itinerary.jsx';
import Community from './pages/Community.jsx';
import Traveller from './pages/Traveller.jsx';
import Account from './pages/Account.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Auth from './pages/Auth.jsx';
import { ForgotPassword, ResetPassword, VerifyEmail } from './pages/AccountPages.jsx';
import AccessGate from './components/AccessGate.jsx';
import VerifyBanner from './components/VerifyBanner.jsx';
import NotFound from './pages/NotFound.jsx';

function Protected({ children }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <div className="page"><p className="muted">Checking your session…</p></div>;
  return user ? children : <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
}

// Page change: a short cross-fade with a small pan, like sliding the map sheet. No exit animation, so navigation never waits.
function Page({ children }) {
  const reduce = useReducedMotion();
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return (
    <motion.main
      key={pathname}
      id="main"
      className="main"
      initial={reduce ? false : { opacity: 0, x: 16 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.22, ease: [0.2, 0.7, 0.2, 1] }}
    >
      {children}
    </motion.main>
  );
}

export default function App() {
  const { locked } = useAuth();
  if (locked) return <AccessGate />;
  return (
    <div className="app">
      <a className="skip" href="#main">Skip to content</a>
      <Rail />
      <Reveal />
      <VerifyBanner />
      <Page>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/plan" element={<Plan />} />
          <Route path="/plan/manual" element={<PlanBuild mode="manual" />} />
          <Route path="/plan/ai" element={<PlanBuild mode="ai" />} />
          <Route path="/plan/edit" element={<PlanBuild mode="edit" />} />
          <Route path="/place/:id" element={<Place />} />
          <Route path="/assistant" element={<Assistant />} />
          <Route path="/explore" element={<Explore />} />
          <Route path="/explore/:slug" element={<Destination />} />
          <Route path="/itineraries/:id" element={<Itinerary />} />
          <Route path="/community" element={<Community />} />
          <Route path="/traveller/:id" element={<Traveller />} />
          <Route path="/account" element={<Protected><Account /></Protected>} />
          <Route path="/dashboard" element={<Protected><Dashboard /></Protected>} />
          <Route path="/login" element={<Auth mode="login" />} />
          <Route path="/signup" element={<Auth mode="signup" />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Page>
    </div>
  );
}
