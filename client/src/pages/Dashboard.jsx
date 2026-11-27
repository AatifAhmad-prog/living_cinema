import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Play, Plus, Sparkles } from 'lucide-react';
import { Topbar, Button, Pill, SectionHeading, FilmCard, Modal } from '../components/DesignSystem';
import RealMovieShelf from '../components/RealMovieShelf';
import { moods } from '../data/catalog';
import { api } from '../lib/api';
import { useDemo } from '../context/DemoContext';
import { useMovieRoom } from '../hooks/useMovieRoom';

export default function Dashboard() {
  const navigate = useNavigate();
  const openMovie = useMovieRoom();
  const { room, favorites, viewer, notify, ensureAuth, updateRoom } = useDemo();
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('Friday Night Lights');
  const [mood, setMood] = useState('cozy');
  const [joinCode, setJoinCode] = useState('');
  const [featured, setFeatured] = useState(null);
  const [recent, setRecent] = useState([]);
  const [stats, setStats] = useState({ roomsCreated: 0, titlesWatched: 0 });

  // Popular TMDB titles replace the old six fictional discovery cards.
  useEffect(() => {
    let active = true;
    api('/api/movies?genre=All&page=1').then(data => {
      if (active) setFeatured(data.movies?.[0] || null);
    }).catch(error => { if (active) notify(error.message); });
    return () => { active = false; };
  }, []);

  // Store the last three opened movies in MongoDB for the signed-in account.
  useEffect(() => {
    if (!viewer) { setRecent([]); return; }
    let active = true;
    api('/api/history/recent').then(data => { if (active) setRecent(data.movies || []); }).catch(() => {});
    api('/api/dashboard').then(data => { if (active) setStats(data); }).catch(() => {});
    return () => { active = false; };
  }, [viewer?.id, room.code]);

  async function create(event) {
    event.preventDefault();
    const data = await openMovie(null, name.trim() || 'Movie Night', mood);
    if (data) setCreateOpen(false);
  }

  // Existing invite codes still join the same Socket.io room.
  async function joinRoom(event) {
    event.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (!code) return;
    try {
      await ensureAuth();
      await api(`/api/rooms/${encodeURIComponent(code)}/join`, { method: 'POST' });
      updateRoom({ code, started: true });
      navigate(`/room?code=${encodeURIComponent(code)}`);
    } catch (error) { notify(error.message); }
  }

  return <div className="dashboard-page">
    <div className="ambient-background"/>
    <Topbar kind="dashboard"/>
    <div className="page-container dashboard-content">
      <section className="dashboard-intro">
        <div><span className="eyebrow"><Sparkles size={15}/> THE LIVING ROOM IS OPEN</span>
          <h1>Good evening<span className="text-amber">{viewer ? `, ${viewer.name}` : ''}.</span> <span className="waving">✳</span></h1>
          <p>What kind of story are we getting lost in tonight?</p>
        </div>
        <Button onClick={() => setCreateOpen(true)}><Plus size={18}/> Create a room</Button>
      </section>

      {/* The featured banner now shows real film artwork and opens that title's watch room. */}
      {featured && <section className="dash-spotlight">
        <div className="spotlight-art"><img src={featured.image} alt={`${featured.title} backdrop`}/></div>
        <div className="spotlight-overlay"/>
        <div className="spotlight-copy"><Pill kind="warm">✦ TONIGHT'S PICK</Pill>
          <h2>{featured.title}</h2><p>{featured.description || 'A story worth sharing.'}</p>
          <div className="spotlight-tags"><span>{featured.year}</span><span>{featured.genre}</span><span>TMDB movie</span></div>
          <div className="spotlight-buttons"><Button onClick={() => openMovie(featured)}><Play size={17} fill="currentColor"/> Open watch room</Button>
            <button className="button button-ghost" onClick={() => document.getElementById('discover-movies')?.scrollIntoView({ behavior: 'smooth' })}>Explore movies <ArrowRight size={17}/></button>
          </div>
        </div><div className="spotlight-mark">MOVIES FROM TMDB</div>
      </section>}

      <section className="quick-lounge"><div className="quick-lounge-info"><div className="lounge-icon">🛋️</div>
        <div><span className="eyebrow">YOUR CORNER OF THE CINEMA</span><h3>{room.code ? 'Your room is still warm.' : 'Your couch is ready.'}</h3>
          <p>{room.name} <span>·</span> {room.code ? `Invite ${room.code}` : 'Create a watch party to get started'}</p>
        </div></div>
        <Button variant="secondary" onClick={() => room.code ? navigate(`/room?code=${encodeURIComponent(room.code)}`) : setCreateOpen(true)}>
          {room.code ? 'Rejoin room' : 'Create a room'} <ArrowRight size={17}/>
        </Button>
      </section>

      {/* A movie is added here when it is clicked, not fabricated as watched. */}
      <section className="catalog-section recently-opened-section">
        <SectionHeading eyebrow="YOUR LAST 3 PICKS" title="Recently opened."
          description="The last three real movies you've selected, saved to your account."/>
        {recent.length ? <div className="catalog-grid">{recent.map(film => <FilmCard key={film.id} film={film} onOpen={openMovie}/>)}</div>
          : <p className="shelf-status">No movies selected yet. Pick one below and it will appear here.</p>}
      </section>

      {/* One TMDB-powered Explore section handles all genre filters and searches. */}
      <RealMovieShelf onSelect={openMovie}/>

      <section className="bottom-widgets"><div className="widget widget-faves">
        <div className="widget-heading"><span className="widget-icon">♥</span><div><span className="eyebrow">YOUR FAVOURITES</span><h3>Saved for later</h3></div></div>
        <p>{favorites.length} saved titles. Use the heart button on a film to add it.</p>
      </div><div className="widget widget-stats"><span className="eyebrow">OUR LITTLE CORNER</span><h3>Every watch party starts somewhere.</h3>
        <div className="stats-row"><div><strong>{stats.roomsCreated}</strong><span>rooms hosted</span></div><div><strong>{stats.titlesWatched}</strong><span>watch interactions</span></div><div><strong>{favorites.length}</strong><span>favourites</span></div></div>
        <small>Room and interaction counts come from MongoDB.</small>
      </div></section>

      <section className="join-strip"><div><span className="eyebrow">HAVE AN INVITATION?</span><h3>There's a seat with your name on it.</h3>
        <p>Paste a friend's invite code to join their watch space.</p></div>
        <form onSubmit={joinRoom}><input aria-label="Room invite code" value={joinCode} onChange={event => setJoinCode(event.target.value)} placeholder="Room code" maxLength={12}/>
          <Button type="submit">Join room <ArrowRight size={17}/></Button></form>
      </section>
    </div>

    <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Set the scene." eyebrow="CREATE YOUR WATCH SPACE">
      <form className="create-form" onSubmit={create}>
        <label>Room name<input value={name} onChange={event => setName(event.target.value)} maxLength={46} required/></label>
        <label>Pick your room mood</label>
        <div className="mood-grid">{moods.map(item => <button key={item.id} type="button" onClick={() => setMood(item.id)} className={`mood-card ${mood === item.id ? 'selected' : ''}`}><span>{item.emoji}</span>{item.name}</button>)}</div>
        <p className="form-footnote">Rooms are stored in MongoDB. Your host can load a supported video link.</p>
        <Button className="create-submit" type="submit">Create my room <ArrowRight size={18}/></Button>
      </form>
    </Modal>
  </div>;
}