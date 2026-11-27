import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import { Button, Logo } from '../components/DesignSystem';
import { api } from '../lib/api';
import { useDemo } from '../context/DemoContext';

const genres = ['Sci-Fi', 'Mystery', 'Romance', 'Drama', 'Adventure', 'Action', 'Comedy', 'Horror', 'Thriller'];
const languages = [['en', 'English'], ['hi', 'Hindi'], ['es', 'Spanish'], ['fr', 'French']];

// Three short steps store the preferences used by personalized discovery.
export default function Onboarding() {
  const navigate = useNavigate();
  const { notify } = useDemo();
  const [step, setStep] = useState(0);
  const [selected, setSelected] = useState(['Sci-Fi']);
  const [locale, setLocale] = useState('en');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function next() {
    if (step < 2) { setStep(step + 1); return; }
    setBusy(true);
    try {
      await api('/api/users/preferences', { method: 'PATCH', body: JSON.stringify({ genres: selected, locale }) });
      notify('Your cozy cinema is ready!');
      navigate('/dashboard');
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }
  function toggle(genre) { setSelected(items => items.includes(genre) ? items.filter(item => item !== genre) : [...items, genre]); }
  return <div className="onboarding-page"><Logo/><div className="onboarding-card"><div className="onboarding-step">WELCOME HOME · {step + 1} OF 3</div>
    <h1>{['What stories do you love?', 'Choose your subtitle language.', 'Invite someone to the couch.'][step]}</h1>
    <p>{['We’ll tailor your recommendations to the genres you pick.', 'The preference is saved for your account. You can still use any supported video captions.', 'Create a room now or skip and come back whenever you like.'][step]}</p>
    {step === 0 && <div className="onboarding-genres">{genres.map(genre => <button key={genre} className={selected.includes(genre) ? 'active' : ''} onClick={() => toggle(genre)}>{selected.includes(genre) && <Check size={14}/>} {genre}</button>)}</div>}
    {step === 1 && <div className="onboarding-genres">{languages.map(([code, label]) => <button key={code} className={locale === code ? 'active' : ''} onClick={() => setLocale(code)}>{label}</button>)}</div>}
    {step === 2 && <div className="onboarding-final">🛋️ ✨ 🍿<p>Different places. Same magic.</p></div>}
    {error && <p className="admin-error">{error}</p>}
    <div className="onboarding-actions"><button onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0}>Back</button><Button onClick={next} disabled={busy}>{step === 2 ? 'Go to Discover' : 'Continue'} <ArrowRight size={18}/></Button></div>
  </div></div>;
}
