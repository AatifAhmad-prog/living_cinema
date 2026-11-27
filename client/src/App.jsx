import { AnimatePresence, motion } from 'framer-motion';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useDemo } from './context/DemoContext';
import { Toast } from './components/DesignSystem';
import ErrorBoundary from './components/ErrorBoundary';
import Landing from './pages/Landing';
import Dashboard from './pages/Dashboard';
import Auth from './pages/Auth';
import LiveRoom from './pages/LiveRoom';
import Admin from './pages/Admin';
import Onboarding from './pages/Onboarding';

// Keep page transitions independent from socket subscriptions inside the Watch Room.
const transition = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
  transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] }
};

export default function App() {
  const location = useLocation();
  const { toast, authLoading } = useDemo();
  if (authLoading) return <div className="boot-screen"><span>✦</span><p>Lighting up the living room…</p></div>;
  return <>
    <ErrorBoundary key={location.pathname}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.main key={location.pathname} {...transition} className="app-page">
          <Routes location={location}>
            <Route path="/" element={<Landing/>}/>
            <Route path="/dashboard" element={<Dashboard/>}/>
            <Route path="/auth" element={<Auth/>}/>
            <Route path="/room" element={<LiveRoom/>}/>
            <Route path="/admin" element={<Admin/>}/>
            <Route path="/onboarding" element={<Onboarding/>}/>
            <Route path="*" element={<Navigate to="/" replace/>}/>
          </Routes>
        </motion.main>
      </AnimatePresence>
    </ErrorBoundary>
    <Toast message={toast}/>
  </>;
}
