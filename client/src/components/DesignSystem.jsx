import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowRight, Clapperboard, Heart, MoonStar, Sparkles, X, Check, Crown, ChevronDown } from 'lucide-react';
import { useDemo } from '../context/DemoContext';
export function Logo({ compact = false }) { return <Link to="/" className="brand" aria-label="Living Cinema home"><span className="brand-mark"><span className="brand-sofa">🛋</span><span className="brand-spark">✦</span></span>{!compact && <span className="brand-text">couch<span>light</span><i>•</i></span>}</Link>; }
export function Button({ children, variant = 'primary', size = '', className = '', onClick, type = 'button', disabled = false, ...props }) { return <button type={type} onClick={onClick} disabled={disabled} className={`button button-${variant} ${size && `button-${size}`} ${className}`} {...props}>{children}</button>; }
export function IconLink({ children, to, className = '' }) { return <Link to={to} className={`button button-primary ${className}`}>{children}</Link>; }
export function Pill({ children, kind = '' }) { return <span className={`pill ${kind && `pill-${kind}`}`}>{children}</span>; }
export function Avatar({ person, size = 'md', showStatus = false }) { return <span className={`avatar avatar-${person.color || 'peach'} avatar-${size}`} title={person.name} aria-label={person.name}><span>{person.initials || person.name.substring(0, 2).toUpperCase()}</span>{person.host && <Crown size={12} className="avatar-crown" fill="currentColor"/>}{showStatus && <b className="presence-dot"/>}</span>; }
export function AvatarStack({ people, limit = 4 }) { return <span className="avatar-stack">{people.slice(0, limit).map(p => <Avatar key={p.id} person={p} size="sm" showStatus/>)}</span>; }
export function SectionHeading({ eyebrow, title, description, action }) { return <div className="section-head"><div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h2>{title}</h2>{description && <p>{description}</p>}</div>{action && <div className="section-action">{action}</div>}</div>; }
export function FilmCard({ film, style = 'default', onOpen, selected = false }) {
    const { favorites, toggleFavorite, notify } = useDemo();
    const navigate = useNavigate();
    return <motion.article layout whileHover={{ y: -5 }} transition={{ type: 'spring', stiffness: 180, damping: 21 }} className={`film-card film-card-${style} ${selected ? 'is-selected' : ''}`}>
  <button className="film-card-main" onClick={() => onOpen ? onOpen(film) : film.id === 'afterglow' ? navigate('/room') : notify('This story is artwork-only in the demo. Try Afterglow for playback.')} aria-label={`Open ${film.title}`}><img
  src={film.image}
  alt={`${film.title} cinematic artwork`}
  loading="lazy"
  onError={(event) => {
    event.currentTarget.onerror = null;

    const fallback = film.id.startsWith('tmdb-')
      ? 'afterglow'
      : film.id;

    event.currentTarget.src = `/art/${fallback}.svg`;
  }}
/><span className="film-vignette"/><span className="film-play">▶</span><span className="film-meta"><span className="film-genre">{film.genre}</span>{typeof film.match === 'number' && <span className="film-match">{film.match}% match</span>}</span></button>
  <div className="film-info"><div><strong>{film.title}</strong><span>{film.year} <span className="dot-separator">·</span> {film.displayDuration}</span></div><button className={`icon-action ${favorites.includes(film.id) ? 'is-favorite' : ''}`} aria-label={`${favorites.includes(film.id) ? 'Remove' : 'Add'} ${film.title} ${favorites.includes(film.id) ? 'from' : 'to'} favorites`} onClick={() => { toggleFavorite(film.id); notify(favorites.includes(film.id) ? 'Removed from your shelf' : 'Saved to your shelf'); }}><Heart size={17} fill={favorites.includes(film.id) ? 'currentColor' : 'none'}/></button></div>
 </motion.article>;
}
export function Modal({ open, onClose, title, eyebrow, children, wide = false }) { return <AnimatePresence>{open && <motion.div className="modal-shade" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={e => { if (e.target === e.currentTarget)
    onClose(); }}><motion.div role="dialog" aria-modal="true" aria-label={title} className={`modal ${wide ? 'modal-wide' : ''}`} initial={{ opacity: 0, y: 32, scale: .97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: .98 }} transition={{ type: 'spring', stiffness: 220, damping: 24 }}><button className="modal-close icon-action" onClick={onClose} aria-label="Close"><X size={19}/></button>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h2>{title}</h2>{children}</motion.div></motion.div>}</AnimatePresence>; }
export function Toast({ message }) { return <AnimatePresence>{message && <motion.div role="status" aria-live="polite" className="toast" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 15 }}><span className="toast-icon"><Check size={16}/></span>{message}</motion.div>}</AnimatePresence>; }
export function Topbar({ kind = 'default' }) { const navigate = useNavigate(); const { viewer, signOut } = useDemo(); return <header className="topbar page-container"><Logo /><nav className="topnav" aria-label="Main navigation"><Link to="/" className={kind === 'landing' ? 'active' : ''}>Home</Link><Link to="/dashboard" className={kind === 'dashboard' ? 'active' : ''}>Discover</Link><Link to="/room" className={kind === 'room' ? 'active' : ''}>Watch Room</Link></nav><div className="topbar-right"><Pill kind="soft"><span className="online-dot"/> LIVE WATCH SPACES</Pill>{viewer ? <button className="header-profile" onClick={async () => { await signOut(); navigate('/'); }} title="Sign out"><span>{viewer.name[0].toUpperCase()}</span>{viewer.name} · Sign out</button> : <button className="top-login" onClick={() => navigate('/auth')}>Sign in <ArrowRight size={16}/></button>}</div></header>; }
