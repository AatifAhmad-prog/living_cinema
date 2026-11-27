import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import Hls from 'hls.js';
import { io } from 'socket.io-client';
import {
  ArrowLeft, Check, Clapperboard, Copy, Crown, Link2, Lock, LockOpen,
  Maximize2, MessageCircle, MonitorUp, Pause, Play, Send, ShieldCheck,
  Sparkles, Users, Wifi, X
} from 'lucide-react';
import { Button, Logo, Pill } from '../components/DesignSystem';
import { formatTime } from '../data/catalog';
import { api, getAccessToken } from '../lib/api';
import { useDemo } from '../context/DemoContext';
import { useScreenShare } from '../hooks/useScreenShare';
import YouTubePlayer, { youtubeId } from '../components/YouTubePlayer';


const emojis = ['❤️', '😂', '😮', '🔥', '👏', '🥹', '💀'];
const originalVideo = '/media/afterglow-demo.mp4';
const roleLabel = person => person?.role === 'host' ? 'Host' : 'Watching';

// The timeline stays interactive for direct video links. YouTube uses its own seek bar.
function SmartTimeline({ position, duration, events, reactions, isHost, seek }) {
  const total = Math.max(duration || 0, 1);
  const progress = Math.min(100, (position / total) * 100);

  return (
    <div className="live-timeline">
      <div className="live-timeline-label">
        <span>✦ SMART STORY TIMELINE</span>
        <span>{formatTime(position)} / {formatTime(duration)}</span>
      </div>

      <div className="live-timeline-track">
        <div className="live-heatmap">
          {Array.from({ length: 20 }, (_, index) => {
            const count = reactions.reduce((totalCount, bucket) => {
              const bucketIndex = Math.floor(bucket.at / Math.max(total / 20, 1));
              return totalCount + (bucketIndex === index ? bucket.count : 0);
            }, 0);

            return (
              <span
                key={index}
                style={{
                  opacity: 0.12 + Math.min(0.82, count * 0.16),
                  height: `${6 + Math.min(28, count * 5)}px`
                }}
                title={`${count} reactions`}
              />
            );
          })}
        </div>

        <div className="live-track-rail">
          <div className="live-track-progress" style={{ width: `${progress}%` }} />

          {events.map(event => (
            <button
              key={event.id}
              type="button"
              className={`live-marker marker-${event.type}`}
              style={{ left: `${Math.min(100, (event.time / total) * 100)}%` }}
              title={`${event.title} · ${formatTime(event.time)}`}
              onClick={() => isHost && seek(event.time)}
              disabled={!isHost}
            >
              {event.type === 'variation' ? '◆' : '✦'}
            </button>
          ))}

          <input
            aria-label="Seek through the story"
            type="range"
            min="0"
            max={total}
            step="0.1"
            value={Math.min(position, total)}
            onChange={event => seek(Number(event.target.value))}
            disabled={!isHost}
          />
        </div>
      </div>

      <p className="live-timeline-hint">
        Teal ✦ trivia · Coral ◆ variations · Warm amber reaction heat
      </p>
    </div>
  );
}

// Room layout and shared watch controls.
// YouTube keeps its own player UI; direct videos use the controls below.
export default function LiveRoom() {
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const code = (params.get('code') || '').trim().toUpperCase();
  const {
    ensureAuth,
    updateRoom,
    notify
  } = useDemo();

  // Room connection and participants.
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState(null);
  const [myId, setMyId] = useState('');
  const [role, setRole] = useState('viewer');
  const [people, setPeople] = useState([]);
  const [messages, setMessages] = useState([]);
  const [chatText, setChatText] = useState('');
  const [panel, setPanel] = useState('chat');

  // Shared playback and screen sharing.
  const [sourceInput, setSourceInput] = useState('');
  const [playback, setPlayback] = useState({
    src: originalVideo,
    position: 0,
    playing: false,
    updatedAt: Date.now()
  });

  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(72);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [youtubePlayTry, setYoutubePlayTry] = useState(0);
  const [isBuffering, setIsBuffering] = useState(false);
  const [ownerId, setOwnerId] = useState(null);
  const [allowSharing, setAllowSharing] = useState(false);
  const [locked, setLocked] = useState(false);
  const [mutedIds, setMutedIds] = useState([]);
  const [hostDisconnected, setHostDisconnected] = useState(false);
  const [reactions, setReactions] = useState([]);
  const [reactionCounts, setReactionCounts] = useState([]);

  // AI timeline events, voting and session recap.
  const [events, setEvents] = useState([]);
  const [trivia, setTrivia] = useState(null);
  const [question, setQuestion] = useState('');
  const [answers, setAnswers] = useState([]);
  const [vote, setVote] = useState(null);
  const [voteResult, setVoteResult] = useState(null);
  const [recap, setRecap] = useState(null);
  const [showRecap, setShowRecap] = useState(false);

  // DOM references used by the players and chat panel.
  const videoRef = useRef(null);
  const playerStageRef = useRef(null);

  const screenRef = useRef(null);
  const clockOffsetRef = useRef(0);

  const chatEndRef = useRef(null);
  const {
    stream,
    remoteStream,
    startShare,
    stopShare,
    isSharing
  } = useScreenShare(socket, ownerId, setError);

  const host = role === 'host';
  const screenVisible = Boolean(ownerId);

  const isYouTube = Boolean(youtubeId(playback.src));
  const hasAuthoredTimeline = !info?.movie && playback.src === originalVideo;

  const showCustomControls = !screenVisible && !isYouTube && Boolean(playback.src);

  // Join the server room using our authenticated account, not local demo state.
  useEffect(() => {
    if (!code) return;
    let active = true;
    let liveSocket;
    (async () => {
      try {
        await ensureAuth();
        await api(`/api/rooms/${encodeURIComponent(code)}/join`, {
          method: 'POST'
        });
        if (!active) return;  
        liveSocket = io(import.meta.env.VITE_SOCKET_URL || undefined, {
        auth: {
          token: getAccessToken(),
          code
        },
        reconnection: true,
        reconnectionAttempts: 12
  });

        setSocket(liveSocket);
        liveSocket.on('connect', () => {
          setConnected(true);
          setError('');
          setHostDisconnected(false);
        });
        liveSocket.on('disconnect', () => setConnected(false));
        liveSocket.on('connect_error', e => {
          setError(`Room connection: ${e.message}`);
          setConnected(false);
        });
        liveSocket.on('room:state', state => {
          setInfo({
            code: state.code,
            name: state.name,
            mood: state.mood,
            movie: state.movie || null
          });
          setMyId(state.you.id);
          setRole(state.role);
          setAllowSharing(state.allowScreenShare);
          setLocked(state.locked);
          setMutedIds(state.mutedIds || []);
          setMessages(state.messages || []);
          setEvents(state.timeline || []);
          setOwnerId(state.screenOwnerSocketId || null);
          setReactionCounts((state.reactionBuckets || []).map(bucket => ({
            at: bucket._id * 5,
            count: bucket.count
          })));
          setPlayback(state.playback);
          updateRoom({
            name: state.name,
            code: state.code,
            mood: state.mood,
            started: true
          });
          if (state.screenOwnerSocketId) liveSocket.emit('screen:request');
        });
        liveSocket.on('room:presence', setPeople);
        liveSocket.on('chat:new', message => setMessages(items => [...items.slice(-149), message]));
        liveSocket.on('reaction:new', reaction => {
          setReactions(items => [...items, reaction]);
          setReactionCounts(items => [...items, {
            at: reaction.at,
            count: 1
          }]);
          setTimeout(() => setReactions(items => items.filter(item => item.id !== reaction.id)), 2200);
        });
        liveSocket.on('playback:update', setPlayback);
        liveSocket.on('sync:state', setPlayback);
        liveSocket.on('host:disconnected', () => setHostDisconnected(true));
        liveSocket.on('host:connected', () => setHostDisconnected(false));
        liveSocket.on('room:trivia', event => {
          setTrivia(event);
          setTimeout(() => setTrivia(old => old?.id === event.id ? null : old), 8000);
        });
        liveSocket.on('screen:permission', setAllowSharing);
        liveSocket.on('screen:started', ({
          ownerSocketId
        }) => {
          setOwnerId(ownerSocketId);
          setAutoplayBlocked(false);
        });
        liveSocket.on('screen:stopped', () => setOwnerId(null));
        liveSocket.on('room:lock', setLocked);
        liveSocket.on('room:muted', setMutedIds);
        liveSocket.on('room:host', ({
          userId
        }) => setRole(userId === getUserIdRef.current ? 'host' : 'viewer'));
        liveSocket.on('room:kicked', () => {
          setError('The host removed you from this room.');
          setConnected(false);
        });
        liveSocket.on('room:ended', () => {
          setError('This room has ended.');
          setConnected(false);
        });
        liveSocket.on('ai:answer', answer => setAnswers(items => [...items, answer]));
        liveSocket.on('vote:opened', data => {
          setVote(data);
          setVoteResult(null);
        });
        liveSocket.on('vote:counts', counts => setVote(old => old ? {
          ...old,
          counts
        } : old));
        liveSocket.on('vote:result', result => {
          setVote(null);
          setVoteResult(result);
        });
      } catch (cause) {
        if (active) setError(cause.message);
      }
    })();
    return () => {
      active = false;
      liveSocket?.disconnect();
    };
    // An invite code identifies one socket subscription, so only reconnect when it changes.
  }, [code]);

  const getUserIdRef = useRef('');

  useEffect(() => {
    getUserIdRef.current = myId;
  }, [myId]);
  
  // Apply the server clock to the HTML5 player; small errors use a gentle rate correction.
  useEffect(() => {
    if (screenVisible || isYouTube || !videoRef.current || !playback) return;
    const video = videoRef.current;
    const now = Date.now() + clockOffsetRef.current;
    const target = Math.max(0, playback.position + (playback.playing ? Math.max(0, now - playback.updatedAt) / 1000 : 0));
    if (Number.isFinite(video.duration)) {
      const drift = target - video.currentTime;
      if (Math.abs(drift) > 0.35) video.currentTime = Math.min(target, video.duration);else video.playbackRate = Math.abs(drift) > 0.08 ? drift > 0 ? 1.04 : 0.96 : 1;
    }
    if (playback.playing && video.paused) video.play().then(() => setAutoplayBlocked(false)).catch(() => setAutoplayBlocked(true));
    if (!playback.playing && !video.paused) video.pause();
    setPosition(target);
  }, [playback, screenVisible, isYouTube]);
  
  // Measure round-trip time so position adjustments use the server's clock, not a guessed badge.
  useEffect(() => {
    if (!socket || !connected) return undefined;
    const ping = async () => {
      const sent = Date.now();
      try {
        const reply = await socket.timeout(4000).emitWithAck('sync:ping', {});
        const received = Date.now();
        if (reply?.ok) clockOffsetRef.current = reply.serverNow - (sent + received) / 2;
      } catch {/* Reconnect automatically handles missing pings. */}
    };
    ping();
    const interval = setInterval(ping, 6000);
    return () => clearInterval(interval);
  }, [socket, connected]);
  
  // Attach HLS.js only when needed; the demo and MP4/WebM use native video.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || screenVisible || isYouTube || !playback.src) return undefined;
    let hls;
    const url = playback.src || originalVideo;
    if (url.toLowerCase().split('?')[0].endsWith('.m3u8') && Hls.isSupported()) {
      hls = new Hls();
      hls.loadSource(url);
      hls.attachMedia(video);
    } else video.src = url;
    return () => {
      hls?.destroy();
    };
  }, [playback.src, screenVisible, isYouTube, info?.code]);
  
  // Mirror the captured display or remote WebRTC stream into the screen element.
  useEffect(() => {
    const element = screenRef.current;
    if (!element) return;
    element.srcObject = stream || remoteStream || null;
    if (element.srcObject) element.play().catch(() => setAutoplayBlocked(true));
  }, [stream, remoteStream, screenVisible]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'end'
    });
  }, [messages, panel]);

  async function emitAck(eventName, payload) {
    if (!socket?.connected) return notify('Room disconnected. Reconnecting…');
    try {
      const reply = await socket.timeout(6000).emitWithAck(eventName, payload);
      if (!reply?.ok) notify(reply?.error || 'Action failed.');
      return reply;
    } catch {
      notify('The room did not respond. Try again.');
    }
  }

  function changePlayback(patch) {
    if (!host) return;
    const current = videoRef.current;
    return emitAck('playback:set', {
      src: playback.src,
      position: current?.currentTime ?? position,
      playing: playback.playing,
      ...patch
    });
  }

  function sendMessage(event) {
    event.preventDefault();
    if (!chatText.trim()) return;
    emitAck('chat:send', {
      text: chatText
    });
    setChatText('');
  }

  function sendEmoji(emoji) {
    emitAck('reaction:send', {
      emoji
    });
  }

  async function setVideoUrl(event) {
    event.preventDefault();
    const link = sourceInput.trim();
    if (!link) return;
    // The server validates the link before broadcasting it to the whole room.
    const reply = await changePlayback({
      src: link,
      position: 0,
      playing: false
    });
    if (reply?.ok) {
      setSourceInput('');
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      window.setTimeout(() => playerStageRef.current?.scrollIntoView({
        behavior: reduced ? 'auto' : 'smooth',
        block: 'start'
      }), 120);
      notify(youtubeId(link) ? 'YouTube player loaded. Press Play to start the group.' : 'Video source loaded. Press Play to start the group.');
    }
  }

  function askAI(event) {
    event?.preventDefault();
    if (!question.trim()) return;
    emitAck('ai:ask', {
      question
    });
    setQuestion('');
  }

  async function copyInvite() {
    const url = `${window.location.origin}/room?code=${encodeURIComponent(code)}`;
    try {
      await navigator.clipboard.writeText(url);
      notify('Invite link copied ✨');
    } catch {
      notify(`Invite code: ${code}`);
    }
  }

  async function share() {
    try {
      if (isSharing) stopShare();
      else await startShare();
    } catch (cause) {
      notify(cause.message);
    }
  }

  async function openRecap() {
    try {
      setRecap(await api(`/api/rooms/${code}/recap`));
      setShowRecap(true);
    } catch (cause) {
      notify(cause.message);
    }
  }
  
  // Draw a high-resolution, downloadable recap card without external image libraries.
  function downloadRecap() {
    if (!recap) return;
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 675;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createLinearGradient(0, 0, 1200, 675);
    gradient.addColorStop(0, '#33243f');
    gradient.addColorStop(.75, '#14101f');
    gradient.addColorStop(1, '#2a4a47');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 1200, 675);
    ctx.fillStyle = '#ffb454';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('✦ THE LIVING CINEMA', 70, 92);
    ctx.fillStyle = '#f6f1e9';
    ctx.font = 'bold 54px sans-serif';
    ctx.fillText((recap.roomName || 'Movie night').slice(0, 27), 70, 175);
    ctx.font = '24px sans-serif';
    ctx.fillStyle = '#a79fbf';
    ctx.fillText('Same story. Same moment. Different places.', 70, 225);
    const values = [['Time together', `${Math.floor((recap.durationSeconds || 0) / 60)} min`], ['Peak participants', recap.peakParticipants], ['Shared reactions', recap.reactions], ['Chat messages', recap.chatMessages], ['AI questions', recap.questionsAsked], ['Trivia moments', recap.triviaShown]];
    values.forEach(([label, value], index) => {
      const x = 70 + index % 3 * 360;
      const y = 320 + Math.floor(index / 3) * 140;
      ctx.fillStyle = '#483550';
      ctx.beginPath();
      ctx.roundRect(x, y, 328, 114, 18);
      ctx.fill();
      ctx.fillStyle = '#ffb454';
      ctx.font = 'bold 36px sans-serif';
      ctx.fillText(String(value ?? 0), x + 22, y + 47);
      ctx.fillStyle = '#d2c3da';
      ctx.font = '17px sans-serif';
      ctx.fillText(label, x + 22, y + 80);
    });
    ctx.fillStyle = '#a79fbf';
    ctx.font = '16px sans-serif';
    ctx.fillText('Shared moments, made together ✦', 70, 624);
    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    link.download = `living-cinema-${code}-recap.png`;
    link.click();
  }

  if (!code) {
    return (
      <div className="live-empty">
        <Logo />
        <h1>No room selected yet.</h1>
        <p>Create a room or open an invitation link from a friend.</p>
        <Button onClick={() => navigate('/dashboard')}>Go to Discover</Button>
      </div>
    );
  }

  if (!info) {
    return (
      <div className="live-empty">
        <Logo />
        <h1>Finding your seat…</h1>
        <p>{error || 'Connecting to your shared room.'}</p>
        <Button onClick={() => navigate('/dashboard')}>Back to Discover</Button>
      </div>
    );
  }

  return (
    <div className={`room-page live-room room-mood-${info.mood}`}>
      <div className="room-ambient" />

      {/* Room header */}
      <header className="room-header">
        <div className="room-header-left">
          <button
            className="room-back"
            onClick={() => navigate('/dashboard')}
            aria-label="Back to dashboard"
          >
            <ArrowLeft size={20} />
          </button>
          <Logo compact />
          <div className="room-header-separator" />
          <div className="room-name">
            <strong>{info.name}</strong>
            <span>ROOM {code} · {host ? 'Host' : 'Participant'}</span>
          </div>
        </div>
        <div className="room-header-right">
          <Pill kind={connected ? 'soft' : 'warm'}>
            <Wifi size={14} /> {connected ? 'CONNECTED' : 'RECONNECTING'}
          </Pill>
          <Button variant="secondary" onClick={copyInvite}>
            <Copy size={16} /> Invite
          </Button>
          <button className="icon-action" onClick={openRecap} title="Session recap">
            <Clapperboard size={18} />
          </button>
        </div>
      </header>

      <div className="room-layout">
        <div className="room-main">
          {/* Shared video and screen sharing */}
          <div className="live-stage" id="watch-video" ref={playerStageRef}>
            <div className="screen-ambient" />
            <div className="live-screen-glow" />
            <div className="live-player">
              {screenVisible ? (
                <video
                  className="live-video"
                  ref={screenRef}
                  autoPlay
                  playsInline
                  controls
                  muted={isSharing}
                />
              ) : isYouTube ? (
                <YouTubePlayer
                  src={playback.src}
                  playback={playback}
                  clockOffset={clockOffsetRef.current}
                  isHost={host}
                  onHostChange={patch => changePlayback(patch)}
                  onProgress={setPosition}
                  onDuration={setDuration}
                  onError={setError}
                  onAutoplayBlocked={() => setAutoplayBlocked(true)}
                  playTrigger={youtubePlayTry}
                  onPlaying={() => {
                    setIsBuffering(false);
                    setAutoplayBlocked(false);
                  }}
                  onPaused={() => setIsBuffering(false)}
                />
              ) : playback.src ? (
                <video
                  className="live-video"
                  ref={videoRef}
                  playsInline
                  preload="metadata"
                  src={playback.src?.split('?')[0].endsWith('.m3u8') ? undefined : playback.src}
                  onDurationChange={event => setDuration(event.target.duration || 0)}
                  onTimeUpdate={event => setPosition(event.target.currentTime)}
                  onWaiting={() => setIsBuffering(true)}
                  onPlaying={() => setIsBuffering(false)}
                  onError={() => setError('This direct video could not be played. Check the URL and CORS settings.')}
                />
              ) : (
                <div className="live-no-source">
                  <strong>{info.movie?.title || 'Watch together'}</strong>
                  <p>
                    TMDB has no playable movie stream. Ask the host to paste an
                    embeddable YouTube video or a direct video link.
                  </p>
                </div>
              )}

              <div className="live-player-top">
                <span>{screenVisible ? '◉ SHARED SCREEN' : '✦ THE LIVING CINEMA'}</span>
                <span>{host ? '♛ HOST' : 'WATCHING TOGETHER'}</span>
              </div>

              {autoplayBlocked && (
                <button
                  className="live-unblock"
                  onClick={() => {
                    if (isYouTube) {
                      setYoutubePlayTry(value => value + 1);
                      setAutoplayBlocked(false);
                    } else {
                      const element = screenVisible ? screenRef.current : videoRef.current;
                      element?.play()
                        .then(() => setAutoplayBlocked(false))
                        .catch(() => notify('Playback needs a click in this browser.'));
                    }
                  }}
                >
                  <Play size={20} /> Tap to enable playback
                </button>
              )}

              {isBuffering && !screenVisible && (
                <span className="live-buffering">Buffering video…</span>
              )}

              {hostDisconnected && (
                <div className="live-host-wait">
                  <Wifi size={23} />
                  <strong>Waiting for the host…</strong>
                  <span>Playback is paused until they reconnect.</span>
                </div>
              )}

              <AnimatePresence>
                {reactions.map(item => (
                  <motion.span
                    key={item.id}
                    className="live-floating-reaction"
                    style={{ left: `${20 + ((item.id.charCodeAt(0) * 7) % 60)}%` }}
                    initial={{ opacity: 0, y: 38, scale: 0.6, rotate: -14 }}
                    animate={{ opacity: [0, 1, 1, 0], y: -210, scale: [0.6, 1.4, 1], rotate: 14 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 2.1, ease: 'easeOut' }}
                  >
                    {item.emoji}
                  </motion.span>
                ))}
              </AnimatePresence>

              {/* YouTube has native controls. Our controls are only for direct video links. */}
              {showCustomControls && (
                <div className="live-player-controls">
                  <button
                    title={host ? 'Play or pause for the room' : 'Only host controls playback'}
                    disabled={!host || !playback.src}
                    onClick={() => changePlayback({ playing: !playback.playing })}
                  >
                    {playback.playing
                      ? <Pause size={21} fill="currentColor" />
                      : <Play size={21} fill="currentColor" />}
                  </button>
                  <span>{formatTime(position)} / {formatTime(duration)}</span>
                  <span className="live-spacer" />
                  <span>{host ? 'Your controls are synced' : 'Host controls playback'}</span>
                  <button
                    title="Fullscreen"
                    onClick={() => playerStageRef.current?.requestFullscreen?.()}
                  >
                    <Maximize2 size={18} />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Keep our timeline for MP4 and HLS; YouTube already has a seek bar. */}
          {showCustomControls && (
            <SmartTimeline
              position={position}
              duration={duration}
              events={events.filter(() => hasAuthoredTimeline)}
              reactions={reactionCounts}
              isHost={host}
              seek={at => changePlayback({ position: at })}
            />
          )}

          {/* Couch avatars and shared reactions */}
          <div className="live-couch">
            <div className="live-couch-top">
              <span>🛋️ YOUR COUCH</span>
              <span>{new Set(people.map(person => person.id)).size} watching</span>
            </div>
            <div className="live-couch-people">
              <AnimatePresence>
                {people.map(person => (
                  <motion.div
                    className="live-couch-person"
                    key={person.socketId}
                    initial={{ y: 25, opacity: 0, scale: 0.7 }}
                    animate={{ y: 0, opacity: 1, scale: 1 }}
                    exit={{ y: 18, opacity: 0 }}
                    transition={{ type: 'spring', stiffness: 130, damping: 15 }}
                  >
                    <div className="live-avatar">
                      {person.name.slice(0, 2).toUpperCase()}
                      {person.role === 'host' && (
                        <Crown size={13} className="live-crown" />
                      )}
                    </div>
                    <span>{person.id === myId ? 'You' : person.name}</span>
                    <small>{roleLabel(person)}</small>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
            <div className="live-couch-seat" />
          </div>

          <div className="live-toolbar">
            <div className="live-reaction-list">
              <span>React together</span>
              {emojis.map(emoji => (
                <button key={emoji} type="button" title={`React ${emoji}`} onClick={() => sendEmoji(emoji)}>
                  {emoji}
                </button>
              ))}
            </div>
            <button className="button button-ghost" onClick={openRecap}>
              <Clapperboard size={16} /> Recap
            </button>
          </div>

          {/* Host-only room options */}
          <div className="live-host-tools">
            <div className="live-tools-head">
              <h3>{host ? 'Host controls' : 'Room options'}</h3>
              <span>
                {screenVisible ? 'Someone is sharing their display' : 'The room is ready for movie night'}
              </span>
            </div>

            {host && (
              <form onSubmit={setVideoUrl} className="live-url-form">
                <label htmlFor="video-link">Paste a YouTube link or direct video URL</label>
                <div>
                  <input
                    id="video-link"
                    type="url"
                    value={sourceInput}
                    onChange={event => setSourceInput(event.target.value)}
                    placeholder="https://youtu.be/VIDEO_ID or https://example.com/video.mp4"
                  />
                  <Button type="submit"><Link2 size={16} /> Load</Button>
                </div>
                <p>
                  Supported: embeddable YouTube links, direct MP4/WebM and CORS-enabled HLS.
                  Videos that block embedding or DRM playback will not work.
                </p>
              </form>
            )}

            <div className="live-tool-actions">
              <button
                onClick={share}
                disabled={!connected || (screenVisible && !isSharing) || (!host && !allowSharing)}
              >
                <MonitorUp size={18} />
                {isSharing ? 'Stop sharing' : 'Share my screen'}
              </button>
              {host && (
                <button onClick={() => emitAck('screen:permission', { allowed: !allowSharing })}>
                  {allowSharing ? <Check size={17} /> : <Lock size={17} />}
                  {allowSharing ? 'Everyone can share' : 'Allow participant sharing'}
                </button>
              )}
              {host && (
                <button onClick={() => emitAck('host:lock', { locked: !locked })}>
                  {locked ? <Lock size={16} /> : <LockOpen size={16} />}
                  {locked ? 'Unlock room' : 'Lock room'}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Chat, AI and people */}
        <aside className="live-sidebar">
          <div className="live-tabs" role="tablist">
            {[
              ['chat', MessageCircle, 'Chat'],
              ['ai', Sparkles, 'AI'],
              ['people', Users, 'People']
            ].map(([tabId, Icon, label]) => (
              <button
                key={tabId}
                role="tab"
                aria-selected={panel === tabId}
                onClick={() => setPanel(tabId)}
                className={panel === tabId ? `selected ${tabId}` : ''}
              >
                <Icon size={17} /> {label}
              </button>
            ))}
          </div>

          {panel === 'chat' && (
            <div className="live-side-content">
              <div className="live-panel-header">
                <h3>Room conversation</h3>
                <p>Real messages from everyone in this room</p>
              </div>
              <div className="live-chat-history">
                {messages.length === 0 && (
                  <p className="live-placeholder">It’s quiet here. Say hello to the couch! 🍿</p>
                )}
                {messages.map(message => (
                  <div
                    className={`live-message ${message.senderId === myId ? 'mine' : ''}`}
                    key={message._id || message.id}
                  >
                    <strong>{message.senderId === myId ? 'You' : message.senderName}</strong>
                    <p>{message.text}</p>
                  </div>
                ))}
                <div ref={chatEndRef} />
              </div>
              <form className="live-chat-form" onSubmit={sendMessage}>
                <input
                  aria-label="Message for the room"
                  placeholder={mutedIds.includes(myId) ? 'Host muted your chat' : 'Say something nice…'}
                  value={chatText}
                  onChange={event => setChatText(event.target.value)}
                  disabled={mutedIds.includes(myId)}
                />
                <button
                  type="submit"
                  disabled={!connected || mutedIds.includes(myId) || !chatText.trim()}
                  aria-label="Send message"
                >
                  <Send size={18} />
                </button>
              </form>
            </div>
          )}

          {panel === 'ai' && (
            <div className="live-side-content live-ai-panel">
              <div className="live-panel-header">
                <span className="live-ai-orb"><Sparkles size={22} /></span>
                <h3>Your spoiler-safe co-pilot</h3>
                <p>Only uses metadata the room has already reached. Sources always included.</p>
              </div>
              <div className="live-ai-quick">
                {['Who is this?', 'Recap so far', 'Explain this scene', 'Tell me a fact'].map(text => (
                  <button
                    key={text}
                    onClick={() => {
                      setQuestion(text);
                      socket?.emit('ai:ask', { question: text });
                    }}
                  >
                    {text}
                  </button>
                ))}
              </div>
              <div className="live-ai-answers">
                {answers.map(answer => (
                  <div className="live-ai-answer" key={answer.id}>
                    <small>You asked: {answer.question}</small>
                    <p>{answer.answer}</p>
                    <div>
                      {answer.sourceEvents.length ? (
                        answer.sourceEvents.map(event => (
                          <span className="live-source-chip" key={event.id}>
                            <ShieldCheck size={13} /> {event.label}
                          </span>
                        ))
                      ) : (
                        <span className="live-source-chip">No sources available</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <form className="live-chat-form" onSubmit={askAI}>
                <input
                  aria-label="Ask the AI"
                  placeholder="Ask without spoilers…"
                  value={question}
                  onChange={event => setQuestion(event.target.value)}
                />
                <button disabled={!question.trim()} aria-label="Ask question">
                  <Sparkles size={18} />
                </button>
              </form>
              <small className="live-ai-note">
                AI timeline answers are available for the authored sample only.
                Real TMDB movies do not supply scene-by-scene metadata.
              </small>
            </div>
          )}

          {panel === 'people' && (
            <div className="live-side-content">
              <div className="live-panel-header">
                <h3>Everyone on the couch</h3>
                <p>Real presence · {people.length} connection(s)</p>
              </div>
              <div className="live-people-list">
                {people.map(person => (
                  <div className="live-person-row" key={person.socketId}>
                    <span className="live-avatar">{person.name.slice(0, 2).toUpperCase()}</span>
                    <div>
                      <strong>{person.id === myId ? 'You' : person.name}</strong>
                      <small>{roleLabel(person)}</small>
                    </div>
                    {host && person.id !== myId && (
                      <div className="live-moderation">
                        <button onClick={() => emitAck('host:mute', { userId: person.id, muted: !mutedIds.includes(person.id) })}>
                          {mutedIds.includes(person.id) ? 'Unmute' : 'Mute'}
                        </button>
                        <button onClick={() => emitAck('host:transfer', { userId: person.id })}>
                          Make host
                        </button>
                        <button onClick={() => emitAck('host:kick', { userId: person.id })}>
                          Remove
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <div className="live-invite">
                <p>Invite a friend to this room</p>
                <code>{code}</code>
                <Button onClick={copyInvite} variant="secondary"><Copy size={16} /> Copy invite</Button>
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Trivia, votes and recap */}
      <AnimatePresence>
        {trivia && (
          <motion.div
            className="live-trivia"
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 18 }}
          >
            <button className="live-close" onClick={() => setTrivia(null)}>
              <X size={17} />
            </button>
            <small>✦ AI TIMELINE TRIVIA</small>
            <strong>{trivia.title}</strong>
            <p>{trivia.text}</p>
          </motion.div>
        )}
      </AnimatePresence>

      {host && hasAuthoredTimeline && events.some(event => event.type === 'variation') && (
        <button
          className="live-vote-trigger"
          onClick={() => emitAck('vote:open', { eventId: events.find(event => event.type === 'variation').id })}
        >
          🗳️ Start group vote
        </button>
      )}

      <AnimatePresence>
        {vote && (
          <motion.div
            className="live-modal-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <div className="live-dialog">
              <span className="eyebrow">THE COUCH DECIDES</span>
              <h2>{vote.title}</h2>
              <p>Pick your favourite pre-approved line. Voting closes soon.</p>
              {vote.choices.map((choice, index) => (
                <button
                  className="live-vote-choice"
                  key={index}
                  onClick={() => emitAck('vote:cast', { index })}
                >
                  <span>{choice}</span>
                  <strong>{vote.counts?.[index] || 0} votes</strong>
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {voteResult && (
        <div className="live-vote-result">
          <button onClick={() => setVoteResult(null)}><X size={15} /></button>
          <strong>🎉 The group chose:</strong>
          <p>{voteResult.choice}</p>
        </div>
      )}

      {showRecap && (
        <div className="live-modal-overlay" onClick={() => setShowRecap(false)}>
          <div className="live-dialog" onClick={event => event.stopPropagation()}>
            <button className="live-close" onClick={() => setShowRecap(false)}>
              <X size={18} />
            </button>
            <span className="eyebrow">YOUR NIGHT IN REVIEW</span>
            <h2>{recap?.roomName || 'Movie night'}</h2>
            <div className="live-recap-grid">
              {[
                ['Time together', `${Math.floor((recap?.durationSeconds || 0) / 60)} min`],
                ['Peak friends', recap?.peakParticipants],
                ['Chat messages', recap?.chatMessages],
                ['Shared reactions', recap?.reactions],
                ['AI questions', recap?.questionsAsked],
                ['Trivia moments', recap?.triviaShown]
              ].map(([label, value]) => (
                <div key={label}>
                  <strong>{value ?? 0}</strong>
                  <span>{label}</span>
                </div>
              ))}
            </div>
            <Button onClick={downloadRecap}>Download recap PNG</Button>
            {host && (
              <button
                className="button button-ghost"
                onClick={() => {
                  emitAck('room:finish', {});
                  setShowRecap(false);
                }}
              >
                End session for everyone
              </button>
            )}
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="live-status-error">
          {error}
          <button onClick={() => setError('')} aria-label="Dismiss error">
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
