import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, Sparkles, Mail, LockKeyhole, UserRound } from 'lucide-react';
import { Logo, Button } from '../components/DesignSystem';
import { useDemo } from '../context/DemoContext';

export default function Auth() {
  const navigate = useNavigate();
  const { authenticate, ensureAuth, notify } = useDemo();
  const [mode, setMode] = useState('register');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // These forms now call Express; passwords never go into localStorage.
  async function submit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await authenticate(mode, { name, email, password });
      notify('Welcome to your living room ✨');
      navigate(mode === 'register' ? '/onboarding' : '/dashboard');
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }
  async function guest() {
    setBusy(true);
    setError('');
    try { await ensureAuth(); navigate('/dashboard'); }
    catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }

  return <div className="auth-page">
    <div className="auth-art"><img src="/art/moonwater.svg" alt="Moonlit illustrated landscape"/><div className="auth-art-overlay"/>
      <div className="auth-art-inner"><Logo/><div><span className="eyebrow">GOOD COMPANY. GREAT STORIES.</span><h1>The best seat in the house is <em>together.</em></h1><p>Come on in. Your next favourite movie night is waiting.</p><div className="auth-art-pills"><span>✦ Cozy rooms</span><span>♡ Better together</span><span>✧ AI companion</span></div></div></div>
    </div>
    <div className="auth-form-side"><Link to="/" className="auth-back">← Back to home</Link><div className="auth-form-content">
      <span className="auth-form-icon">✦</span><span className="eyebrow">WELCOME TO THE LIVING ROOM</span>
      <h2>{mode === 'register' ? 'Make yourself at home.' : 'So happy you’re back.'}</h2><p>Everything you need for the next movie night.</p>
      <div className="auth-mode-switch"><button className={mode === 'register' ? 'selected' : ''} onClick={() => { setMode('register'); setError(''); }}>Create account</button><button className={mode === 'login' ? 'selected' : ''} onClick={() => { setMode('login'); setError(''); }}>Sign in</button></div>
      <form onSubmit={submit} className="auth-form">
        {mode === 'register' && <label>What should we call you?<span className="auth-input"><UserRound size={18}/><input value={name} onChange={e => setName(e.target.value)} placeholder="Your name" autoComplete="name" required/></span></label>}
        <label>Email address<span className="auth-input"><Mail size={18}/><input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" required/></span></label>
        <label>Password<span className="auth-input"><LockKeyhole size={18}/><input type={visible ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 8 characters" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} minLength={8} required/><button type="button" onClick={() => setVisible(v => !v)} aria-label={visible ? 'Hide password' : 'Show password'}>{visible ? <EyeOff size={17}/> : <Eye size={17}/>}</button></span></label>
        {error && <div role="alert" className="form-error">{error}</div>}
        <Button type="submit" className="auth-submit" disabled={busy}>{busy ? 'Connecting…' : mode === 'register' ? 'Create my account' : 'Sign in'} <ArrowRight size={18}/></Button>
      </form>
      <div className="demo-divider">or jump right in</div>
      <Button variant="secondary" className="auth-demo-button" onClick={guest} disabled={busy}><Sparkles size={17}/> Continue as a guest</Button>
      <p className="auth-disclaimer">Your account and room data are stored by the Express + MongoDB backend. Guest sessions are temporary and cannot recover forgotten access.</p>
    </div></div>
  </div>;
}
