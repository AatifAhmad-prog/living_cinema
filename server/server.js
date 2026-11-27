import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import { promisify } from 'node:util';
import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { Server as SocketServer } from 'socket.io';
import { authoredTimeline } from '../client/src/data/catalog.js';
import {
  REACTIONS, MOODS, DEMO_VIDEO, playbackAt, validVideoUrl,
  cleanDisplayName, cleanRoomCode, answerFromTimeline, validTimeline, youtubeVideoId
} from './lib/logic.js';

const PORT = Number(process.env.PORT || 4000);
const ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
const JWT_SECRET = process.env.JWT_SECRET;
const scrypt = promisify(crypto.scrypt);

if (!JWT_SECRET || JWT_SECRET.length < 32 || /GENERATE|REPLACE|PASTE|YOUR_/i.test(JWT_SECRET) || !process.env.MONGODB_URI) {
  console.error('Add MONGODB_URI and a 32+ character JWT_SECRET to server/.env.');
  process.exit(1);
}

// Keep user records, room history and shared interactions in MongoDB.
const userSchema = new mongoose.Schema({
  email: { type: String, unique: true, sparse: true },
  name: { type: String, required: true },
  passwordHash: String,
  passwordSalt: String,
  role: { type: String, enum: ['viewer', 'admin'], default: 'viewer' },
  isGuest: { type: Boolean, default: false },
  refreshHash: String,
  preferences: { genres: { type: [String], default: [] }, locale: { type: String, default: 'en' } }
}, { timestamps: true });
const roomSchema = new mongoose.Schema({
  code: { type: String, unique: true, required: true },
  name: { type: String, required: true },
  mood: { type: String, default: 'cozy' },
  hostId: { type: String, required: true },
  allowScreenShare: { type: Boolean, default: false },
  locked: { type: Boolean, default: false },
  mutedIds: { type: [String], default: [] },
  kickedIds: { type: [String], default: [] },
  playback: { src: String, position: Number, playing: Boolean, updatedAt: Number },
  // Store only TMDB metadata, never a copyrighted movie file.
  movie: { id: String, title: String, image: String, genre: String, year: String },
  status: { type: String, default: 'live' },
  questionsAsked: { type: Number, default: 0 },
  triviaShown: { type: Number, default: 0 },
  peakParticipants: { type: Number, default: 0 },
  startedAt: { type: Date, default: Date.now },
  endedAt: Date
}, { timestamps: true });
const messageSchema = new mongoose.Schema({
  roomCode: { type: String, required: true, index: true },
  senderId: String,
  senderName: String,
  text: String
}, { timestamps: true });
const reactionSchema = new mongoose.Schema({
  roomCode: { type: String, index: true }, senderId: String, emoji: String,
  at: Number
}, { timestamps: true });
const interactionSchema = new mongoose.Schema({
  userId: { type: String, index: true }, titleId: String, roomCode: String,
  titleName: String, image: String, genre: String,
  watchedSeconds: Number, completed: Boolean, rating: Number
}, { timestamps: true });
const timelineSchema = new mongoose.Schema({
  titleId: { type: String, unique: true },
  title: String, duration: Number, events: { type: [mongoose.Schema.Types.Mixed], default: [] }
}, { timestamps: true });

const User = mongoose.model('User', userSchema);
const Room = mongoose.model('Room', roomSchema);
const Message = mongoose.model('Message', messageSchema);
const Reaction = mongoose.model('Reaction', reactionSchema);
const Interaction = mongoose.model('Interaction', interactionSchema);
const Timeline = mongoose.model('Timeline', timelineSchema);

// The last three selected films are saved per account, without inventing watch time.
const openedMovieSchema = new mongoose.Schema({
  userId: { type: String, required: true, index: true },
  movieId: { type: String, required: true },
  title: String, image: String, genre: String, year: String
}, { timestamps: true });
openedMovieSchema.index({ userId: 1, movieId: 1 }, { unique: true });
const OpenedMovie = mongoose.model('OpenedMovie', openedMovieSchema);


// Start Express and Socket.io on the SAME backend port.
const app = express();
app.disable('x-powered-by');
app.use(cors({ origin: ORIGIN, credentials: true }));
app.use(express.json({ limit: '250kb' }));
const httpServer = http.createServer(app);
const io = new SocketServer(httpServer, { cors: { origin: ORIGIN, credentials: true }, maxHttpBufferSize: 64_000 });

const playback = new Map();
const screenOwners = new Map();
const votes = new Map();
const triviaSeen = new Map();
const movieCache = new Map();
const chatQueues = new Map();
const roomHosts = new Map();
const livePermissions = new Map();
const liveMuted = new Map();
let cachedTimeline = null;
let cachedTimelineUntil = 0;
const GENRES = { All: null, 'Sci-Fi': 878, Mystery: 9648, Romance: 10749, Drama: 18, Adventure: 12, Action: 28, Comedy: 35, Horror: 27, Thriller: 53 };

function fail(res, status, message) { return res.status(status).json({ error: message }); }
function hash(value) { return crypto.createHash('sha256').update(value).digest('hex'); }
function cleanEmail(value) { return String(value || '').trim().toLowerCase().slice(0, 254); }
function isEmail(value) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value); }
function publicUser(user) { return { id: String(user._id), name: user.name, email: user.email || '', role: user.role, isGuest: user.isGuest, preferences: user.preferences }; }
function defaultPlayback(src = DEMO_VIDEO) { return { src, position: 0, playing: false, updatedAt: Date.now() }; }
function getPlayback(room) {
  if (!playback.has(room.code)) playback.set(room.code, room.playback?.updatedAt ? room.playback.toObject?.() || room.playback : defaultPlayback());
  return playbackAt(playback.get(room.code));
}
function getMembers(code) {
  return [...(io.sockets.adapter.rooms.get(code) || [])].map(id => io.sockets.sockets.get(id)).filter(Boolean)
    .map(socket => ({ id: socket.data.userId, socketId: socket.id, name: socket.data.name, role: socket.data.role }));
}
// Serialize chat writes per room so clients observe the same message order.
function enqueueChat(code, task) {
  const previous = chatQueues.get(code) || Promise.resolve();
  const next = previous.catch(() => {}).then(task);
  chatQueues.set(code, next);
  next.finally(() => { if (chatQueues.get(code) === next) chatQueues.delete(code); }).catch(() => {});
  return next;
}
function publishPresence(code) {
  const members = getMembers(code);
  io.to(code).emit('room:presence', members);
  Room.updateOne({ code }, { $max: { peakParticipants: new Set(members.map(m => m.id)).size } }).catch(() => {});
}
async function getTimeline() {
  if (cachedTimeline && Date.now() < cachedTimelineUntil) return cachedTimeline;
  const stored = await Timeline.findOne({ titleId: 'afterglow' }).lean();
  cachedTimeline = stored?.events?.length ? stored.events : authoredTimeline;
  cachedTimelineUntil = Date.now() + 5_000;
  return cachedTimeline;
}

// Issue short-lived access JWTs; rotate refresh cookies when the app reloads.
function setRefreshCookie(res, refreshToken) {
  res.cookie('cinema_refresh', refreshToken, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000, path: '/api/auth'
  });
}
async function issueSession(user, res) {
  const id = String(user._id);
  const accessToken = jwt.sign({ sub: id, kind: 'access' }, JWT_SECRET, { expiresIn: '30m' });
  const refreshToken = jwt.sign({ sub: id, kind: 'refresh', nonce: crypto.randomUUID() }, JWT_SECRET, { expiresIn: '7d' });
  user.refreshHash = hash(refreshToken);
  await user.save();
  setRefreshCookie(res, refreshToken);
  res.json({ token: accessToken, user: publicUser(user) });
}
function readCookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').map(part => part.trim().split(/=(.*)/s).slice(0, 2)).filter(parts => parts.length === 2));
}
async function accessUser(token) {
  const claims = jwt.verify(token, JWT_SECRET);
  if (claims.kind !== 'access') throw new Error('Not an access token');
  const user = await User.findById(claims.sub);
  if (!user) throw new Error('Unknown account');
  return user;
}
async function requireUser(req, res, next) {
  try { req.user = await accessUser((req.headers.authorization || '').replace(/^Bearer\s+/i, '')); next(); }
  catch { fail(res, 401, 'Sign in to continue.'); }
}
function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') return fail(res, 403, 'Admin permission required.');
  next();
}

// Real register / login / guest / refresh endpoints (not a fake frontend form).
app.post('/api/auth/register', async (req, res) => {
  const email = cleanEmail(req.body.email);
  const password = String(req.body.password || '');
  const name = cleanDisplayName(req.body.name);
  if (!isEmail(email) || password.length < 8 || password.length > 128) return fail(res, 400, 'Use a valid email and a password of at least 8 characters.');
  try {
    if (await User.exists({ email })) return fail(res, 409, 'An account with this email already exists.');
    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = (await scrypt(password, salt, 64)).toString('hex');
    const user = await User.create({ name, email, passwordHash, passwordSalt: salt });
    await issueSession(user, res);
  } catch (error) { fail(res, 500, 'Could not register.'); }
});
app.post('/api/auth/login', async (req, res) => {
  const user = await User.findOne({ email: cleanEmail(req.body.email), isGuest: false });
  const input = String(req.body.password || '');
  if (!user || !user.passwordHash || input.length > 128) return fail(res, 401, 'Invalid email or password.');
  const supplied = await scrypt(input, user.passwordSalt, 64);
  const expected = Buffer.from(user.passwordHash, 'hex');
  if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) return fail(res, 401, 'Invalid email or password.');
  await issueSession(user, res);
});
app.post('/api/auth/guest', async (req, res) => {
  const user = await User.create({ name: cleanDisplayName(req.body.name || 'Movie Guest'), isGuest: true });
  await issueSession(user, res);
});
app.post('/api/auth/refresh', async (req, res) => {
  try {
    const token = readCookies(req).cinema_refresh;
    const claims = jwt.verify(token, JWT_SECRET);
    if (claims.kind !== 'refresh') throw new Error('Wrong token');
    const user = await User.findById(claims.sub);
    if (!user?.refreshHash || user.refreshHash !== hash(token)) throw new Error('Expired session');
    await issueSession(user, res);
  } catch { fail(res, 401, 'Session expired. Sign in again.'); }
});
app.post('/api/auth/logout', requireUser, async (req, res) => {
  req.user.refreshHash = undefined;
  await req.user.save();
  res.clearCookie('cinema_refresh', { path: '/api/auth' });
  res.json({ ok: true });
});
app.get('/api/auth/me', requireUser, (req, res) => res.json({ user: publicUser(req.user) }));

// Health endpoint lets you tell an API issue from a broken React page.
app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'living-cinema-api', database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected' }));
app.get('/', (_req, res) => res.send('Living Cinema API is running. Open http://localhost:5173 for the app.'));


// Onboarding preferences and dashboard statistics are saved per real account.
app.patch('/api/users/preferences', requireUser, async (req, res) => {
  const validGenres = Object.keys(GENRES).filter(genre => genre !== 'All');
  const genres = Array.isArray(req.body.genres) ? req.body.genres.filter(genre => validGenres.includes(genre)).slice(0, 8) : [];
  const locale = String(req.body.locale || 'en').slice(0, 12);
  req.user.preferences = { genres, locale };
  await req.user.save();
  res.json({ preferences: req.user.preferences });
});
app.get('/api/dashboard', requireUser, async (req, res) => {
  const userId = String(req.user.id);
  const [rooms, interactions, latest] = await Promise.all([
    Room.countDocuments({ hostId: userId }),
    Interaction.countDocuments({ userId }),
    Room.find({ hostId: userId }).sort({ createdAt: -1 }).limit(3).select('code name mood status').lean()
  ]);
  res.json({ roomsCreated: rooms, titlesWatched: interactions, recentRooms: latest });
});

// Build a room's selected movie from TMDB's trusted metadata, not browser-supplied titles.
async function getTmdbSelection(movieId) {
  const id = String(movieId);

  if (!process.env.TMDB_TOKEN || !/^\d{1,10}$/.test(id)) {
    return null;
  }

  // Movie details already loaded from TMDB.
  const listedMovie = [...movieCache.values()]
    .flatMap(entry => entry.value?.movies || [])
    .find(movie => movie.id === `tmdb-${id}`);

  const url = new URL(`https://api.themoviedb.org/3/movie/${id}`);
  url.searchParams.set('append_to_response', 'videos');
  url.searchParams.set('language', 'en-US');

  let lastError;

  // Retry once when TMDB has a temporary connection issue.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${process.env.TMDB_TOKEN}`
        },
        signal: AbortSignal.timeout(6500)
      });

      if (!response.ok) {
        throw new Error(`TMDB returned ${response.status}`);
      }

      const data = await response.json();
      const videos = data.videos?.results || [];

      const validTrailer = item =>
        item.site === 'YouTube' &&
        item.type === 'Trailer' &&
        /^[a-zA-Z0-9_-]{11}$/.test(item.key);

      const trailer =
        videos.find(item => validTrailer(item) && item.official) ||
        videos.find(validTrailer);

      return {
        movie: {
          id: `tmdb-${data.id}`,
          title: String(data.title || '').slice(0, 130),
          image: data.backdrop_path
            ? `https://image.tmdb.org/t/p/w780${data.backdrop_path}`
            : '',
          genre: data.genres?.[0]?.name || 'Movie',
          year: (data.release_date || '').slice(0, 4)
        },
        trailerUrl: trailer
          ? `https://www.youtube.com/watch?v=${trailer.key}`
          : ''
      };
    } catch (error) {
      lastError = error;

      if (attempt === 0) {
        await new Promise(resolve => setTimeout(resolve, 350));
      }
    }
  }

  // Use the movie details we already fetched if the trailer API fails.
  if (listedMovie) {
    console.warn(
      `TMDB details unavailable for ${id}: ${lastError?.message}`
    );

    return {
      movie: {
        id: listedMovie.id,
        title: listedMovie.title,
        image: listedMovie.image,
        genre: listedMovie.genre,
        year: listedMovie.year
      },
      trailerUrl: ''
    };
  }

  throw new Error('TMDB could not load this movie. Please try again.');
}


// Authenticated REST routes manage room creation, invites, and persisted recaps.
app.post('/api/rooms', requireUser, async (req, res) => {
  const name = String(req.body.name || '').trim().slice(0, 60) || 'Movie Night';
  const mood = MOODS.has(req.body.mood) ? req.body.mood : 'cozy';
  try {
    const selected = req.body.movieId ? await getTmdbSelection(req.body.movieId) : null;
    if (req.body.movieId && !selected) return fail(res, 400, 'Select a valid TMDB movie first.');
    const room = await Room.create({
      code: crypto.randomBytes(6).toString('hex').toUpperCase(), name, mood,
      hostId: String(req.user.id), movie: selected?.movie,
      playback: defaultPlayback(selected ? selected.trailerUrl : DEMO_VIDEO)
    });
    // Clicking a movie updates its recent-selection entry for this account.
    if (selected?.movie) {
      await OpenedMovie.findOneAndUpdate(
        { userId: String(req.user.id), movieId: selected.movie.id },
        { $set: { title: selected.movie.title, image: selected.movie.image,
          genre: selected.movie.genre, year: selected.movie.year || '' } },
        { upsert: true, setDefaultsOnInsert: true }
      );
    }
    res.status(201).json({ code: room.code, name: room.name, mood: room.mood,
      movie: selected?.movie || null, trailerAvailable: Boolean(selected?.trailerUrl) });
  } catch (error) { fail(res, 502, `Could not create room: ${error.message}`); }
});
app.get('/api/rooms/:code', requireUser, async (req, res) => {
  const room = await Room.findOne({ code: cleanRoomCode(req.params.code) });
  if (!room) return fail(res, 404, 'Room not found.');
  if (room.kickedIds.includes(String(req.user.id))) return fail(res, 403, 'You were removed from this room.');
  res.json({ code: room.code, name: room.name, mood: room.mood, movie: room.movie || null, hostId: room.hostId, role: room.hostId === String(req.user.id) ? 'host' : 'viewer', allowScreenShare: room.allowScreenShare, locked: room.locked, status: room.status });
});
app.post('/api/rooms/:code/join', requireUser, async (req, res) => {
  const room = await Room.findOne({ code: cleanRoomCode(req.params.code) });
  if (!room) return fail(res, 404, 'Room not found.');
  if (room.status !== 'live') return fail(res, 409, 'This room has ended.');
  if (room.kickedIds.includes(String(req.user.id))) return fail(res, 403, 'You were removed from this room.');
  if (room.locked && room.hostId !== String(req.user.id)) return fail(res, 403, 'This room is locked.');
  if (new Set(getMembers(room.code).map(m => m.id)).size >= 50 && !getMembers(room.code).some(m => m.id === String(req.user.id))) return fail(res, 409, 'This room is full.');
  res.json({ code: room.code, name: room.name, mood: room.mood });
});
app.get('/api/rooms/:code/recap', requireUser, async (req, res) => {
  const code = cleanRoomCode(req.params.code);
  const room = await Room.findOne({ code }).lean();
  if (!room) return fail(res, 404, 'Room not found.');
  const [messages, reactions] = await Promise.all([Message.countDocuments({ roomCode: code }), Reaction.countDocuments({ roomCode: code })]);
  const durationSeconds = Math.round(((room.endedAt || new Date()) - room.startedAt) / 1000);
  res.json({ roomName: room.name, code, durationSeconds, peakParticipants: room.peakParticipants, chatMessages: messages, reactions, questionsAsked: room.questionsAsked, triviaShown: room.triviaShown, status: room.status });
});

// Discover and search actual TMDB movie artwork, with genre filters and pagination.
app.get('/api/movies', async (req, res) => {
  const genre = String(req.query.genre || 'All');
  if (!Object.hasOwn(GENRES, genre)) return fail(res, 400, 'Unknown genre.');
  if (!process.env.TMDB_TOKEN) return fail(res, 503, 'Add TMDB_TOKEN to server/.env to load real movies.');
  const search = String(req.query.search || '').trim().slice(0, 100);
  const page = Math.max(1, Math.min(500, Number.parseInt(req.query.page, 10) || 1));
  const key = `${genre}:${search}:${page}`;
  const cached = movieCache.get(key);
  if (cached && cached.expires > Date.now()) return res.json(cached.value);
  try {
    const url = new URL(`https://api.themoviedb.org/3/${search ? 'search' : 'discover'}/movie`);
    url.searchParams.set('language', 'en-US');
    url.searchParams.set('include_adult', 'false');
    url.searchParams.set('page', String(page));
    if (search) url.searchParams.set('query', search);
    else {
      url.searchParams.set('sort_by', 'popularity.desc');
      if (GENRES[genre]) url.searchParams.set('with_genres', String(GENRES[genre]));
    }
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${process.env.TMDB_TOKEN}` },
      signal: AbortSignal.timeout(7000)
    });
    if (!response.ok) throw new Error(`TMDB error ${response.status}`);
    const data = await response.json();
    const movies = (data.results || [])
      .filter(movie => movie.backdrop_path && (!search || !GENRES[genre] || movie.genre_ids?.includes(GENRES[genre])))
      .map(movie => ({
        id: `tmdb-${movie.id}`, title: movie.title, year: (movie.release_date || '').slice(0, 4),
        genre: genre === 'All' ? (Object.entries(GENRES).find(([, id]) => id && movie.genre_ids?.includes(id))?.[0] || 'Movie') : genre,
        genres: movie.genre_ids?.map(id => Object.entries(GENRES).find(([, genreId]) => genreId === id)?.[0]).filter(Boolean) || [],
        image: `https://image.tmdb.org/t/p/w780${movie.backdrop_path}`,
        description: movie.overview, displayDuration: 'Open film', source: 'tmdb', match: null
      }));
    const value = {
      movies, page, totalPages: Math.min(500, data.total_pages || 1), source: 'tmdb',
      attribution: 'This product uses the TMDB API but is not endorsed or certified by TMDB.'
    };
    movieCache.set(key, { value, expires: Date.now() + 15 * 60_000 });
    res.json(value);
  } catch (error) { fail(res, 502, `TMDB unavailable: ${error.message}`); }
});

// Save interactions for simple personalized discovery (not a fabricated model score).
// Store a movie in watch history only after a participant really starts watching it.
app.post('/api/interactions', requireUser, async (req, res) => {
  const roomCode = cleanRoomCode(req.body.roomCode);
  const room = await Room.findOne({ code: roomCode }).lean();
  if (!room?.movie?.id?.startsWith('tmdb-')) return fail(res, 400, 'No TMDB movie selected in this room.');
  const watchedSeconds = Math.max(5, Math.min(86400, Number(req.body.watchedSeconds) || 5));
  await Interaction.findOneAndUpdate(
    { userId: String(req.user.id), roomCode, titleId: room.movie.id },
    { $set: { titleName: room.movie.title, image: room.movie.image,
      genre: room.movie.genre, watchedSeconds, completed: Boolean(req.body.completed) } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  res.json({ ok: true });
});

// Last three actual TMDB movie cards opened by this signed-in account.
app.get('/api/history/recent', requireUser, async (req, res) => {
  const opened = await OpenedMovie.find({ userId: String(req.user.id) })
    .sort({ updatedAt: -1 }).limit(3).lean();
  res.json({ movies: opened.map(item => ({
    id: item.movieId, title: item.title, image: item.image,
    genre: item.genre || 'Movie', genres: [item.genre || 'Movie'],
    year: item.year || '', displayDuration: 'Open again', source: 'tmdb'
  })) });
});

// Recommend real TMDB titles using the account's saved genre preferences.
app.get('/api/recommendations', requireUser, async (req, res) => {
  if (!process.env.TMDB_TOKEN) return fail(res, 503, 'Configure TMDB_TOKEN to see recommendations.');
  try {
    const preferred = (req.user.preferences?.genres || []).find(genre => GENRES[genre]) || 'All';
    const selected = await OpenedMovie.find({ userId: String(req.user.id) }).select('movieId').lean();
    const excluded = new Set(selected.map(item => item.movieId));
    const url = new URL('https://api.themoviedb.org/3/discover/movie');
    url.searchParams.set('language', 'en-US');
    url.searchParams.set('include_adult', 'false');
    url.searchParams.set('sort_by', 'popularity.desc');
    if (GENRES[preferred]) url.searchParams.set('with_genres', String(GENRES[preferred]));
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${process.env.TMDB_TOKEN}` },
      signal: AbortSignal.timeout(7000)
    });
    if (!response.ok) throw new Error(`TMDB returned ${response.status}`);
    const data = await response.json();
    const movies = (data.results || []).filter(movie => movie.backdrop_path && !excluded.has(`tmdb-${movie.id}`))
      .slice(0, 6).map(movie => ({
        id: `tmdb-${movie.id}`, title: movie.title, year: (movie.release_date || '').slice(0, 4),
        genre: preferred === 'All' ? 'Movie' : preferred,
        genres: preferred === 'All' ? [] : [preferred],
        image: `https://image.tmdb.org/t/p/w780${movie.backdrop_path}`,
        description: movie.overview, displayDuration: 'Open film', match: null, source: 'tmdb'
      }));
    res.json({ movies, reason: preferred === 'All' ? 'Popular films on TMDB' : `Based on your ${preferred} preference` });
  } catch (error) { fail(res, 502, `Recommendations unavailable: ${error.message}`); }
});

// Only an admin can replace authored timeline JSON; validation returns readable errors.
app.get('/api/timeline', async (_req, res) => {
  const events = await getTimeline();
  res.json({ titleId: 'afterglow', duration: 72, events });
});
app.post('/api/admin/timeline', requireUser, requireAdmin, async (req, res) => {
  const events = req.body.events;
  const error = validTimeline(events, 72);
  if (error) return fail(res, 400, error);
  await Timeline.findOneAndUpdate({ titleId: 'afterglow' }, { $set: { title: 'Afterglow', duration: 72, events } }, { upsert: true, new: true });
  cachedTimeline = events;
  cachedTimelineUntil = Date.now() + 5_000;
  res.json({ ok: true, count: events.length });
});

// Require a signed login session before opening a real-time connection.
io.use(async (socket, next) => {
  try {
    const user = await accessUser(socket.handshake.auth?.token);
    const code = cleanRoomCode(socket.handshake.auth?.code);
    const room = await Room.findOne({ code });
    if (!room || room.status !== 'live') throw new Error('Room does not exist or has ended.');
    if (room.kickedIds.includes(String(user.id))) throw new Error('You were removed from this room.');
    if (room.locked && room.hostId !== String(user.id)) throw new Error('Room locked.');
    if (!getMembers(code).some(member => member.id === String(user.id)) && new Set(getMembers(code).map(member => member.id)).size >= 50) throw new Error('Room full.');
    socket.data = { userId: String(user.id), name: user.name, code, role: room.hostId === String(user.id) ? 'host' : 'viewer' };
    next();
  } catch (error) { next(new Error(error.message || 'Unauthorized.')); }
});

// Helpers keep socket acknowledgements and moderation consistent.
function ackError(ack, message) { if (typeof ack === 'function') ack({ ok: false, error: message }); }
function ackOk(ack, extra = {}) { if (typeof ack === 'function') ack({ ok: true, ...extra }); }
function isHost(socket, room) { return (roomHosts.get(room.code) || room.hostId) === socket.data.userId; }

io.on('connection', async socket => {
  const code = socket.data.code;
  const room = await Room.findOne({ code });
  if (!room) return socket.disconnect(true);
  socket.join(code);
  const messages = await Message.find({ roomCode: code }).sort({ createdAt: -1 }).limit(80).lean();
  const reactionBuckets = await Reaction.aggregate([{ $match: { roomCode: code } }, { $group: { _id: { $floor: { $divide: ['$at', 5] } }, count: { $sum: 1 } } }]);
  const events = await getTimeline();
  socket.emit('room:state', {
    code, name: room.name, mood: room.mood, role: isHost(socket, room) ? 'host' : 'viewer',
    you: { id: socket.data.userId, name: socket.data.name },
    allowScreenShare: livePermissions.get(code) ?? room.allowScreenShare, locked: room.locked, mutedIds: liveMuted.get(code) || room.mutedIds,
    playback: getPlayback(room), movie: room.movie || null, messages: messages.reverse(),
    reactionBuckets, timeline: (room.movie?.id ? [] : events).map(event => ({ id: event.id, time: event.time, type: event.type, title: event.type === 'variation' ? 'Variation point' : 'Scene marker' })), screenOwnerSocketId: screenOwners.get(code) || null
  });
  publishPresence(code);
  if (isHost(socket, room)) io.to(code).emit('host:connected');

  // Messages are validated, throttled, saved and then broadcast in room order.
  socket.on('chat:send', async (payload = {}, ack) => {
    try {
      if ((liveMuted.get(code) || room.mutedIds).includes(socket.data.userId)) return ackError(ack, 'Host muted your chat.');
      const text = String(payload.text || '').trim().slice(0, 300);
      if (!text) return ackError(ack, 'Message is empty.');
      if (Date.now() - (socket.data.lastChat || 0) < 450) return ackError(ack, 'You are sending too quickly.');
      socket.data.lastChat = Date.now();
      await enqueueChat(code, async () => {
        const message = await Message.create({ roomCode: code, senderId: socket.data.userId, senderName: socket.data.name, text });
        io.to(code).emit('chat:new', message.toObject());
      });
      ackOk(ack);
    } catch { ackError(ack, 'Could not save chat.'); }
  });

  // Small emoji packets are broadcast to everyone, then used for the heatmap.
  socket.on('reaction:send', async (payload = {}, ack) => {
    if (!REACTIONS.has(payload.emoji)) return ackError(ack, 'Unsupported reaction.');
    if (Date.now() - (socket.data.lastReaction || 0) < 300) return ackError(ack, 'Slow down.');
    socket.data.lastReaction = Date.now();
    const at = getPlayback(room).position;
    const reaction = { id: crypto.randomUUID(), senderId: socket.data.userId, emoji: payload.emoji, at };
    io.to(code).emit('reaction:new', reaction);
    Reaction.create({ roomCode: code, senderId: socket.data.userId, emoji: payload.emoji, at }).catch(() => {});
    ackOk(ack);
  });

  // Only the CURRENT host can play, pause, seek or change the media source.
  socket.on('playback:set', async (payload = {}, ack) => {
    if (!isHost(socket, room)) return ackError(ack, 'Only the host controls playback.');
    if (screenOwners.has(code)) return ackError(ack, 'Stop screen sharing first.');
    if (Date.now() - (socket.data.lastPlayback || 0) < 80) return ackError(ack, 'Too many playback events.');
    const previous = getPlayback(room);
    const src = payload.src === undefined ? previous.src : String(payload.src);
    const position = Number(payload.position ?? previous.position);
    if (!validVideoUrl(src)) return ackError(ack, 'Use an embeddable YouTube URL or a direct HTTPS MP4/WebM/HLS link.');
    if (!Number.isFinite(position) || position < 0 || position > 86400) return ackError(ack, 'Invalid timestamp.');
    socket.data.lastPlayback = Date.now();
    const state = { src, position, playing: Boolean(payload.playing), updatedAt: Date.now() };
    playback.set(code, state);
    io.to(code).emit('playback:update', state);
    Room.updateOne({ code }, { $set: { playback: state } }).catch(() => {});
    ackOk(ack);
  });
  socket.on('sync:ping', (_payload, ack) => ackOk(ack, { serverNow: Date.now(), playback: getPlayback(room) }));

  // Participants can share ONLY when the host enables permission.
  socket.on('screen:permission', async ({ allowed } = {}, ack) => {
    if (!isHost(socket, room)) return ackError(ack, 'Host only.');
    room.allowScreenShare = allowed === true;
    livePermissions.set(code, room.allowScreenShare);
    await Room.updateOne({ code }, { $set: { allowScreenShare: room.allowScreenShare } });
    io.to(code).emit('screen:permission', room.allowScreenShare);
    if (!room.allowScreenShare && screenOwners.has(code)) {
      const owner = io.sockets.sockets.get(screenOwners.get(code));
      if (owner && !isHost(owner, room)) { screenOwners.delete(code); io.to(code).emit('screen:stopped'); }
    }
    ackOk(ack);
  });
  socket.on('screen:start', (_payload = {}, ack) => {
    if (!isHost(socket, room) && !(livePermissions.get(code) ?? room.allowScreenShare)) return ackError(ack, 'Ask the host to allow screen sharing.');
    if (screenOwners.has(code)) return ackError(ack, 'Someone is already sharing.');
    screenOwners.set(code, socket.id);
    const state = { ...getPlayback(room), playing: false, updatedAt: Date.now() };
    playback.set(code, state);
    io.to(code).emit('playback:update', state);
    io.to(code).emit('screen:started', { ownerSocketId: socket.id, name: socket.data.name });
    ackOk(ack);
  });
  socket.on('screen:stop', (_payload = {}, ack) => {
    if (screenOwners.get(code) !== socket.id && !isHost(socket, room)) return ackError(ack, 'You cannot stop another participant’s stream.');
    screenOwners.delete(code);
    io.to(code).emit('screen:stopped');
    ackOk(ack);
  });
  socket.on('screen:ready', () => {
    if (screenOwners.get(code) === socket.id) io.to(code).emit('screen:ready');
  });
  socket.on('screen:request', () => {
    const owner = screenOwners.get(code);
    if (owner && owner !== socket.id) io.to(owner).emit('screen:viewer', { viewerSocketId: socket.id });
  });
  socket.on('webrtc:signal', ({ to, description, candidate } = {}) => {
    const target = io.sockets.sockets.get(to);
    const owner = screenOwners.get(code);
    if (!target || target.data.code !== code || !owner || (socket.id !== owner && to !== owner)) return;
    io.to(to).emit('webrtc:signal', { from: socket.id, description, candidate });
  });

  // Host moderation is enforced at the socket layer, not just hidden in React.
  socket.on('host:lock', async ({ locked } = {}, ack) => {
    if (!isHost(socket, room)) return ackError(ack, 'Host only.');
    room.locked = Boolean(locked);
    await Room.updateOne({ code }, { $set: { locked: room.locked } });
    io.to(code).emit('room:lock', room.locked);
    ackOk(ack);
  });
  socket.on('host:mute', async ({ userId, muted } = {}, ack) => {
    if (!isHost(socket, room)) return ackError(ack, 'Host only.');
    if (userId === room.hostId) return ackError(ack, 'Cannot mute the host.');
    const mutedIds = liveMuted.get(code) || room.mutedIds;
    room.mutedIds = muted ? [...new Set([...mutedIds, userId])] : mutedIds.filter(id => id !== userId);
    liveMuted.set(code, room.mutedIds);
    await Room.updateOne({ code }, { $set: { mutedIds: room.mutedIds } });
    io.to(code).emit('room:muted', room.mutedIds);
    ackOk(ack);
  });
  socket.on('host:kick', async ({ userId } = {}, ack) => {
    if (!isHost(socket, room)) return ackError(ack, 'Host only.');
    if (userId === room.hostId) return ackError(ack, 'Cannot remove the host.');
    room.kickedIds = [...new Set([...room.kickedIds, userId])];
    await room.save();
    for (const member of [...io.sockets.sockets.values()]) {
      if (member.data.code === code && member.data.userId === userId) {
        member.emit('room:kicked');
        member.disconnect(true);
      }
    }
    ackOk(ack);
  });
  socket.on('host:transfer', async ({ userId } = {}, ack) => {
    if (!isHost(socket, room)) return ackError(ack, 'Host only.');
    if (!getMembers(code).some(m => m.id === userId)) return ackError(ack, 'Pick someone who is in the room.');
    room.hostId = userId;
    roomHosts.set(code, userId);
    await Room.updateOne({ code }, { $set: { hostId: userId } });
    for (const member of [...io.sockets.sockets.values()]) {
      if (member.data.code === code) member.data.role = member.data.userId === userId ? 'host' : 'viewer';
    }
    io.to(code).emit('room:host', { userId });
    ackOk(ack);
  });
  socket.on('room:finish', async (_payload = {}, ack) => {
    if (!isHost(socket, room)) return ackError(ack, 'Host only.');
    room.status = 'ended';
    room.endedAt = new Date();
    await room.save();
    io.to(code).emit('room:ended');
    ackOk(ack);
  });

  // AI answers are generated on the SERVER using timeline entries before the current room timestamp.
  socket.on('ai:ask', async ({ question } = {}, ack) => {
    try {
      if (Date.now() - (socket.data.lastAsk || 0) < 1500) return ackError(ack, 'Wait a moment between questions.');
      socket.data.lastAsk = Date.now();
      const q = String(question || '').trim().slice(0, 400);
      if (!q) return ackError(ack, 'Enter a question.');
      // TMDB provides descriptions and trailers, not a scene-by-scene spoiler-safe timeline.
      if (room.movie?.id?.startsWith('tmdb-')) {
        const data = { id: crypto.randomUUID(), question: q, name: socket.data.name,
          time: getPlayback(room).position,
          answer: 'I do not have verified scene-by-scene metadata for this film, so I cannot safely answer without spoilers.',
          sourceEvents: [] };
        socket.emit('ai:answer', data);
        ackOk(ack, { answer: data });
        return;
      }
      const events = await getTimeline();
      const timestamp = getPlayback(room).position;
      const result = answerFromTimeline(q, timestamp, events);
      const data = { id: crypto.randomUUID(), question: q, name: socket.data.name, time: timestamp, ...result };
      await Room.updateOne({ code }, { $inc: { questionsAsked: 1 } });
      socket.emit('ai:answer', data);
      ackOk(ack, { answer: data });
    } catch { ackError(ack, 'The AI timeline could not be read.'); }
  });

  // Timed votes can only use pre-authored choices; never generate plot changes live.
  socket.on('vote:open', async ({ eventId } = {}, ack) => {
    if (!isHost(socket, room)) return ackError(ack, 'Host only.');
    const event = (await getTimeline()).find(item => item.id === eventId && item.type === 'variation');
    if (!event) return ackError(ack, 'Not an authored variation.');
    if (votes.has(code)) return ackError(ack, 'A vote is already open.');
    const state = { eventId, choices: event.choices, endsAt: Date.now() + 15_000, ballots: new Map() };
    votes.set(code, state);
    io.to(code).emit('vote:opened', { eventId, title: event.title, choices: event.choices, endsAt: state.endsAt, counts: event.choices.map(() => 0) });
    setTimeout(() => {
      if (votes.get(code) !== state) return;
      const counts = state.choices.map((_, i) => [...state.ballots.values()].filter(v => v === i).length);
      const winner = counts.indexOf(Math.max(...counts));
      io.to(code).emit('vote:result', { eventId, counts, winner, choice: state.choices[winner] });
      votes.delete(code);
    }, 15_000).unref?.();
    ackOk(ack);
  });
  socket.on('vote:cast', ({ index } = {}, ack) => {
    const state = votes.get(code);
    if (!state || Date.now() > state.endsAt || !Number.isInteger(index) || index < 0 || index >= state.choices.length) return ackError(ack, 'This vote is no longer open.');
    state.ballots.set(socket.data.userId, index);
    io.to(code).emit('vote:counts', state.choices.map((_, i) => [...state.ballots.values()].filter(v => v === i).length));
    ackOk(ack);
  });

  // A departing host pauses the room; reconnecting clients receive the current snapshot.
  socket.on('disconnect', () => {
    if (screenOwners.get(code) === socket.id) { screenOwners.delete(code); io.to(code).emit('screen:stopped'); }
    if (isHost(socket, room) && !getMembers(code).some(m => m.id === socket.data.userId)) {
      const state = { ...getPlayback(room), playing: false, updatedAt: Date.now() };
      playback.set(code, state);
      io.to(code).emit('playback:update', state);
      io.to(code).emit('host:disconnected');
    }
    publishPresence(code);
  });
});

// Periodic authoritative snapshots correct drift and trigger timeline trivia once per crossing.
setInterval(async () => {
  for (const code of io.sockets.adapter.rooms.keys()) {
    if (!/^[A-F0-9]{12}$/.test(code)) continue;
    const state = playback.get(code);
    if (!state) continue;
    const current = playbackAt(state);
    io.to(code).emit('sync:state', current);
    if (!state.playing || state.src !== DEMO_VIDEO) continue;
    const events = await getTimeline();
    const seen = triviaSeen.get(code) || new Set();
    for (const event of events.filter(item => item.type === 'trivia' && item.time <= current.position)) {
      if (!seen.has(event.id)) {
        seen.add(event.id);
        io.to(code).emit('room:trivia', event);
        Room.updateOne({ code }, { $inc: { triviaShown: 1 } }).catch(() => {});
      }
    }
    triviaSeen.set(code, seen);
  }
}, 800).unref?.();

// Fail early when database settings are wrong; then listen on the configured port.
try {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 });
  httpServer.listen(PORT, () => console.log(`Living Cinema API ready at http://localhost:${PORT}`));
} catch (error) {
  console.error('MongoDB connection failed:', error.message);
  process.exit(1);
}
