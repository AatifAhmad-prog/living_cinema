import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { api, restoreSession, setAccessToken } from '../lib/api';

const DemoContext = createContext(null);
function load(key, fallback) {
  try { const value = window.localStorage.getItem(key); return value ? JSON.parse(value) : fallback; }
  catch { return fallback; }
}

export function DemoProvider({ children }) {
  // The backend refresh cookie restores the real account after page refresh.
  const [viewer, setViewer] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const activeUser = useRef(null);
  const pendingGuest = useRef(null);
  const [room, setRoom] = useState(() => {
    const saved = load('cinema.room', { name: 'Friday Night Lights', code: '', mood: 'cozy', started: false });
    return /^[A-F0-9]{12}$/.test(saved.code || '') ? saved : { name: 'Friday Night Lights', code: '', mood: 'cozy', started: false };
  });
  const [favorites, setFavorites] = useState(() => load('cinema.favorites', ['afterglow']));
  const [toast, setToast] = useState('');

  useEffect(() => {
    let active = true;
    restoreSession().then(user => { if (active) { activeUser.current = user; setViewer(user); } }).finally(() => { if (active) setAuthLoading(false); });
    return () => { active = false; };
  }, []);
  useEffect(() => { localStorage.setItem('cinema.room', JSON.stringify(room)); }, [room]);
  useEffect(() => { localStorage.setItem('cinema.favorites', JSON.stringify(favorites)); }, [favorites]);
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  // Guests are real backend identities too; each incognito window gets its own account.
  async function ensureAuth() {
    if (activeUser.current) return activeUser.current;
    if (!pendingGuest.current) {
      pendingGuest.current = api('/api/auth/guest', {
        method: 'POST', body: JSON.stringify({ name: 'Movie Guest' })
      }).then(data => {
        setAccessToken(data.token);
        activeUser.current = data.user;
        setViewer(data.user);
        return data.user;
      }).finally(() => { pendingGuest.current = null; });
    }
    return pendingGuest.current;
  }
  async function authenticate(mode, details) {
    const data = await api(`/api/auth/${mode}`, { method: 'POST', body: JSON.stringify(details) });
    setAccessToken(data.token);
    activeUser.current = data.user;
    setViewer(data.user);
    return data.user;
  }
  async function signOut() {
    try { if (viewer) await api('/api/auth/logout', { method: 'POST' }); } catch { /* Clear the local session even if the network is down. */ }
    setAccessToken(null);
    activeUser.current = null;
    setViewer(null);
    setRoom({ name: 'Movie Night', code: '', mood: 'cozy', started: false });
  }
  const updateRoom = patch => setRoom(previous => ({ ...previous, ...patch }));
  const toggleFavorite = id => setFavorites(ids => ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id]);

  return <DemoContext.Provider value={{
    viewer, setViewer, authLoading, ensureAuth, authenticate, signOut,
    room, updateRoom, favorites, toggleFavorite, toast, notify: setToast
  }}>{children}</DemoContext.Provider>;
}
export const useDemo = () => useContext(DemoContext);
