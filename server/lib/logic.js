import { authoredTimeline } from '../../client/src/data/catalog.js';
import { getDemoAnswer } from '../../client/src/data/aiDemo.js';

export const REACTIONS = new Set(['❤️', '😂', '😮', '🔥', '👏', '🥹', '💀']);
export const MOODS = new Set(['cozy', 'hype', 'starlit', 'horror']);
export const DEMO_VIDEO = '/media/afterglow-demo.mp4';

// Calculate playback from a stable server timestamp instead of writing every second.
export function playbackAt(state, now = Date.now()) {
  const position = Math.max(0, Number(state?.position) || 0);
  const updatedAt = Number(state?.updatedAt) || now;
  return {
    src: state?.src ?? DEMO_VIDEO,
    position: position + (state?.playing ? Math.max(0, now - updatedAt) / 1000 : 0),
    playing: Boolean(state?.playing),
    updatedAt: now
  };
}

// Accept YouTube watch/share/embed URLs without treating them as raw video files.
export function youtubeVideoId(value) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    const host = url.hostname.toLowerCase();
    let id = null;
    if (host === 'youtu.be') id = url.pathname.split('/')[1];
    else if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com'].includes(host)) {
      if (url.pathname === '/watch') id = url.searchParams.get('v');
      else if (/^\/(embed|shorts|live)\//.test(url.pathname)) id = url.pathname.split('/')[2];
    }
    return /^[a-zA-Z0-9_-]{11}$/.test(id || '') ? id : null;
  } catch { return null; }
}

// YouTube needs its IFrame API; direct MP4/WebM/HLS still use the HTML5 player.
export function validVideoUrl(value) {
  if (value === DEMO_VIDEO || value === '') return true;
  if (typeof value !== 'string' || value.length > 2048) return false;
  if (youtubeVideoId(value)) return true;
  try {
    const url = new URL(value);
    if (url.username || url.password || url.hash) return false;
    if (!['https:', 'http:'].includes(url.protocol)) return false;
    if (url.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(url.hostname)) return false;
    return /\.(mp4|webm|m3u8)$/i.test(url.pathname);
  } catch { return false; }
}

export function cleanDisplayName(value) {
  return String(value || 'Guest').trim().slice(0, 32) || 'Guest';
}

export function cleanRoomCode(value) {
  return String(value || '').trim().toUpperCase().replace(/[^A-F0-9]/g, '').slice(0, 12);
}

// The authored timeline is the source of truth. No future scenes reach the answer.
export function answerFromTimeline(question, timestamp, timeline = authoredTimeline) {
  const time = Math.max(0, Number(timestamp) || 0);
  const q = String(question || '').slice(0, 400);
  if (timeline === authoredTimeline) return getDemoAnswer(q, time);
  const matches = timeline.filter(item => item.time <= time && item.type !== 'variation');
  const terms = q.toLowerCase().split(/\W+/).filter(word => word.length > 3);
  const ranked = matches.map(item => ({ item, score: terms.reduce((score, term) => score + (String(item.text + ' ' + item.title).toLowerCase().includes(term) ? 1 : 0), 0) }))
    .filter(row => row.score > 0).sort((a, b) => b.score - a.score).slice(0, 2).map(row => row.item);
  return ranked.length
    ? { answer: ranked.map(item => item.text).join(' '), sourceEvents: ranked.map(item => ({ id: item.id, label: item.source || item.title })) }
    : { answer: 'No verified timeline information is available for that question yet. I won’t invent an answer.', sourceEvents: [] };
}

export function validTimeline(events, duration = 86400) {
  if (!Array.isArray(events) || !events.length || events.length > 500) return 'Provide 1–500 timeline entries.';
  let lastTime = -1;
  for (const [index, entry] of events.entries()) {
    if (typeof entry?.id !== 'string' || !/^[a-zA-Z0-9_-]{2,60}$/.test(entry.id)) return `Entry ${index + 1}: invalid id.`;
    if (!Number.isFinite(entry.time) || entry.time < lastTime || entry.time < 0 || entry.time > duration) return `Entry ${index + 1}: timestamps must be ordered and within the video.`;
    if (!['scene', 'trivia', 'character', 'glossary', 'variation'].includes(entry.type)) return `Entry ${index + 1}: invalid type.`;
    if (typeof entry.title !== 'string' || !entry.title.trim() || typeof entry.text !== 'string' || !entry.text.trim()) return `Entry ${index + 1}: title and text required.`;
    if (entry.type === 'variation' && (!Array.isArray(entry.choices) || entry.choices.length < 2 || entry.choices.length > 4 || entry.choices.some(choice => typeof choice !== 'string' || !choice.trim()))) return `Entry ${index + 1}: variation needs 2–4 authored choices.`;
    lastTime = entry.time;
  }
  if (new Set(events.map(entry => entry.id)).size !== events.length) return 'Timeline entry IDs must be unique.';
  return null;
}
