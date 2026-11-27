import { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { FilmCard, SectionHeading } from './DesignSystem';
import { api } from '../lib/api';

const genres = ['All', 'Sci-Fi', 'Action', 'Mystery', 'Romance', 'Comedy', 'Horror', 'Drama', 'Adventure', 'Thriller'];

// TMDB is the only source for discovery. Pagination keeps each genre useful.
export default function RealMovieShelf({ onSelect }) {
  const [genre, setGenre] = useState('All');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [movies, setMovies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      setQuery(search.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const params = new URLSearchParams({ genre, search: query, page: String(page) });
    api(`/api/movies?${params}`, { signal: controller.signal })
      .then(data => {
        if (controller.signal.aborted) return;
        setMovies(old => page === 1 ? data.movies : [...old, ...data.movies.filter(m => !old.some(x => x.id === m.id))]);
        setTotalPages(data.totalPages || 1);
      })
      .catch(cause => { if (!controller.signal.aborted) { setError(cause.message); if (page === 1) setMovies([]); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [genre, query, page]);

  function selectGenre(value) { setGenre(value); setPage(1); setMovies([]); }

  return <section className="catalog-section actual-movie-section" id="discover-movies">
    <SectionHeading eyebrow="EXPLORE REAL MOVIES" title="Find your next favourite."
      description="Browse real movie artwork and open a watch room for a trailer or your own authorized video link." />
    <div className="catalog-tools">
      <label className="search-field"><Search size={18}/>
        <input aria-label="Search real movies" placeholder="Search movie titles..." value={search} onChange={event => setSearch(event.target.value)}/>
        {search && <button aria-label="Clear search" onClick={() => setSearch('')}><X size={16}/></button>}
      </label>
      <div className="filter-chips" aria-label="Browse real movies by genre">
        {genres.map(item => <button key={item} className={`filter-chip ${genre === item ? 'active' : ''}`} onClick={() => selectGenre(item)}>{item}</button>)}
      </div>
    </div>
    <div className="catalog-grid">{movies.map(film => <FilmCard key={film.id} film={film} onOpen={onSelect}/>)}</div>
    {loading && <p className="shelf-status">Loading real movie artwork…</p>}
    {!loading && !error && movies.length === 0 && <p className="shelf-status">No matching movies found in this genre.</p>}
    {error && <p className="shelf-status" role="alert">{error}</p>}
    {!loading && !error && page < totalPages && <button className="button button-secondary shelf-more" onClick={() => setPage(n => n + 1)}>Load more films</button>}
    <p className="shelf-status">Movie information and images: TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB. Movie files are not supplied by TMDB.</p>
  </section>;
}
