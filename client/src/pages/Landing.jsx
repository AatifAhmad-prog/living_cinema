import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, ArrowUpRight, Clapperboard, Play, Sparkles, Heart, MessageCircle, Radio, PlayCircle, MoonStar, WandSparkles, Users, CheckCircle2 } from 'lucide-react';
import { Topbar, Button, Pill, AvatarStack, SectionHeading, FilmCard } from '../components/DesignSystem';
import { people } from '../data/catalog';
import { api } from '../lib/api';
import { useMovieRoom } from '../hooks/useMovieRoom';
import { useDemo } from '../context/DemoContext';
const reveal = { initial: { opacity: 0, y: 25 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, amount: .2 }, transition: { duration: .55 } };
function MiniCinema({ featured }) {
    const navigate = useNavigate();
    return <motion.div className="hero-cinema" initial={{ opacity: 0, y: 25, rotateX: 5 }} animate={{ opacity: 1, y: 0, rotateX: 0 }} transition={{ duration: .8, delay: .15 }}>
  <div className="hero-cinema-header"><span><span className="cinema-dot"/> Friday night with friends</span><span className="cinema-live"><Radio size={13}/> Live room</span></div>
  <div className="hero-screen-wrap"><div className="hero-screen-halo"/><button className="hero-screen" onClick={() => navigate('/dashboard')} aria-label="Explore real movies"><img src={featured?.image || "/art/afterglow.svg"} alt={featured ? `${featured.title} movie backdrop` : "Cinematic concept illustration"}/><span className="hero-screen-shine"/><span className="hero-screen-play"><Play size={24} fill="currentColor"/></span><div className="hero-screen-subtitle"><span>{featured?.title || "MOVIE NIGHT"}</span><span className="hero-screen-subtitle-caption">The story is better together.</span></div></button></div>
  <div className="hero-room-bottom"><span className="cinema-watchers"><AvatarStack people={people}/> <span><strong>4 friends</strong><small>watching with you</small></span></span><div className="hero-room-message"><span>❤️</span> Sara just reacted!</div></div>
  <div className="floating-ai"><span className="ai-orb"><Sparkles size={19}/></span><div><strong>AI Co-Pilot</strong><span>Ask about anything on screen</span></div><div className="ai-signal"/></div>
  <div className="floating-chat"><span className="emoji-smile">😍</span><div><strong>Ali</strong><span>This scene is unreal!!</span></div></div>
 </motion.div>;
}
export default function Landing() {
    const navigate = useNavigate();
    const openMovie = useMovieRoom();
    const { viewer } = useDemo();
    const [recentMovies, setRecentMovies] = useState([]);
    const [featured, setFeatured] = useState(null);
    const start = () => navigate('/dashboard');

    // A real TMDB film appears in the preview instead of a fictional catalogue poster.
    useEffect(() => {
      let active = true;
      api('/api/movies?genre=All&page=1').then(data => {
        if (active) setFeatured(data.movies?.[0] || null);
      }).catch(() => {});
      return () => { active = false; };
    }, []);

    // Keep the landing shelf personal rather than showing three fake demo movies.
    useEffect(() => {
      if (!viewer) { setRecentMovies([]); return; }
      let active = true;
      api('/api/history/recent').then(data => { if (active) setRecentMovies(data.movies || []); }).catch(() => {});
      return () => { active = false; };
    }, [viewer?.id]);
    return <div className="landing-page"><div className="ambient-background"/><Topbar kind="landing"/>
  <section className="hero page-container"><div className="hero-copy"><motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .1 }}><span className="eyebrow hero-eyebrow"><span className="small-spark">✦</span> THE MOVIE NIGHT, REIMAGINED</span></motion.div><motion.h1 initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .2, duration: .55 }}>Different places.<br /><em>Same magic.</em><span className="headline-star">✳</span></motion.h1><motion.p className="hero-description" initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .3 }}>Your favourite stories feel better together. Bring your people, press play, and let the whole room come alive—no matter how far apart you are.</motion.p><motion.div className="hero-actions" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .4 }}><Button className="button-hero" onClick={start}>Create your room <ArrowRight size={19}/></Button><Link to="/dashboard" className="text-link">Explore the cinema <ArrowUpRight size={17}/></Link></motion.div><div className="hero-proof"><AvatarStack people={people}/><span><strong>Made for your people</strong><small>Cozy nights. Big feelings. Zero distance.</small></span></div></div><MiniCinema featured={featured} /></section>
  <div className="ticker"><span>✦ YOUR COUCH, CONNECTED</span><span>✦ WATCH IN PERFECT SYNC</span><span>✦ LITTLE MOMENTS, TOGETHER</span><span>✦ AI THAT KNOWS THE STORY</span><span>✦ THE NEXT BEST MOVIE NIGHT</span></div>
  <section className="features page-container" id="features"><motion.div {...reveal}><SectionHeading eyebrow="MORE THAN A WATCH PARTY" title={<>It’s not just watching.<br /><span className="highlight-serif">It’s being there.</span></>} description="All the little moments of a real movie night, finally together in one place."/></motion.div>
   <div className="feature-grid">
    <motion.article {...reveal} className="feature-card feature-together"><span className="feature-index">01 / TOGETHER</span><div className="feature-graphic graphic-couch"><span className="couch-lamp">✦</span><div className="graphic-people"><span>😊</span><span>😎</span><span>🥰</span><span>🤩</span></div><span className="couch-seat"/><span className="little-heart">💛</span></div><h3>Pull up a seat.</h3><p>See your friends on the couch, send floating reactions, and feel every moment together.</p></motion.article>
    <motion.article {...reveal} className="feature-card feature-sync"><span className="feature-index">02 / IN SYNC</span><div className="feature-graphic graphic-sync"><span className="sync-ring sync-ring-1"/><span className="sync-ring sync-ring-2"/><span className="sync-center"><Play size={30} fill="currentColor"/></span><div className="graphic-sync-label"><CheckCircle2 size={15}/> One shared moment</div></div><h3>Same scene. Same second.</h3><p>Play, pause, and pick up together. Nobody has to say “wait, where are you?”</p></motion.article>
    <motion.article {...reveal} className="feature-card feature-copilot"><span className="feature-index">03 / A LITTLE MAGIC</span><div className="feature-graphic graphic-ai"><div className="ai-brain"><Sparkles size={28}/></div><div className="ai-question">Wait, who is that? <span>↗</span></div><div className="ai-answer">That’s Mira—she first appears at 00:23.</div></div><h3>Curiosity invited.</h3><p>Ask the story questions without leaving the moment, with a spoiler-conscious AI companion.</p></motion.article>
   </div>
  </section>
  <section className="steps-section"><div className="page-container"><motion.div {...reveal}><SectionHeading eyebrow="EASY AS 1, 2, MOVIE NIGHT" title="A little less planning. A lot more popcorn."/></motion.div><div className="steps-grid">{[['01', 'Make a room', 'Pick a movie and set the mood.'], ['02', 'Bring your people', 'Share your invite and let friends gather.'], ['03', 'Let the story unfold', 'Watch, react, chat, and ask AI together.']].map(s => <div className="step-card" key={s[0]}><div className="step-number">{s[0]}</div><h3>{s[1]}</h3><p>{s[2]}</p></div>)}</div></div></section>
  <section className="movie-preview page-container"><SectionHeading eyebrow="YOUR LAST 3 PICKS" title="Recently opened." description="Your last three movie selections, saved to your account." action={<Link to="/dashboard#discover-movies" className="text-link">Explore real movies <ArrowRight size={17}/></Link>}/>{recentMovies.length ? <div className="landing-movies">{recentMovies.map(film => <FilmCard key={film.id} film={film} onOpen={openMovie}/>)}</div> : <p className="shelf-status">No movie history yet. Choose a real film in Discover and it'll appear here.</p>}</section>
  <section className="closing-section page-container"><div className="closing-content"><span className="closing-star">✦</span><h2>Good stories deserve<br /><em>good company.</em></h2><p>The popcorn is ready. Your friends are one invite away.</p><Button onClick={start}>Start your movie night <ArrowRight size={18}/></Button></div></section>
  <footer className="page-container landing-footer"><span>🛋 <strong>couchlight</strong> <small>(working name)</small></span><span>Same story. Same moment. Different places.</span><span>Movie details by TMDB · Video sources are separate</span></footer>
 </div>;
}
