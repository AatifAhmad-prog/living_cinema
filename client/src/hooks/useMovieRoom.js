import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useDemo } from '../context/DemoContext';

// Opening a real movie creates a room for its official trailer, if TMDB provides one.
// TMDB does not provide the movie itself, so the host can load their own authorized link.
export function useMovieRoom() {
  const navigate = useNavigate();
  const { ensureAuth, updateRoom, notify } = useDemo();

  return async (movie = null, name = '', mood = 'cozy') => {
    try {
      await ensureAuth();
      const movieId = movie?.id?.startsWith('tmdb-') ? movie.id.slice(5) : undefined;
      const data = await api('/api/rooms', {
        method: 'POST',
        body: JSON.stringify({
          name: name || (movie ? `${movie.title} · Watch Party` : 'Friday Movie Night'),
          mood,
          ...(movieId ? { movieId } : {})
        })
      });
      updateRoom({ code: data.code, name: data.name, mood: data.mood, started: true });
      navigate(`/room?code=${encodeURIComponent(data.code)}`);
      if (movieId && !data.trailerAvailable) {
        notify('No embeddable trailer listed. The host can paste an authorized video link.');
      }
      return data;
    } catch (error) {
      notify(error.message || 'Could not open this watch room.');
      return null;
    }
  };
}
