import { useEffect, useMemo, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { useWatchHistory } from '../hooks/useWatchHistory';
import { fetchMovieList } from '../services/kkphim';
import type { MovieItem } from '../types/movie';
import { MovieRow } from './MovieRow';

export function ForYouRow() {
  const { watchStats, history } = useWatchHistory();
  const { t } = useLanguage();

  const topGenre = useMemo(() => {
    const entries = Object.values(watchStats.byGenre);
    if (entries.length === 0) return null;
    return entries.sort((a, b) => b.seconds - a.seconds)[0];
  }, [watchStats.byGenre]);

  const topCountry = useMemo(() => {
    const entries = Object.values(watchStats.byCountry);
    if (entries.length === 0) return null;
    return entries.sort((a, b) => b.seconds - a.seconds)[0];
  }, [watchStats.byCountry]);

  const watchedSlugs = useMemo(() => {
    const set = new Set<string>(Object.keys(watchStats.byMovie));
    for (const h of history) set.add(h.slug);
    return set;
  }, [watchStats.byMovie, history]);

  const [items, setItems] = useState<MovieItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [fallbackToGenreOnly, setFallbackToGenreOnly] = useState(false);

  const hasPreference =
    watchStats.totalSeconds > 0 && Boolean(topGenre || topCountry);

  const genreSlug = topGenre?.slug || '';
  const countrySlug = topCountry?.slug || '';

  useEffect(() => {
    if (!hasPreference) {
      setItems([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setFallbackToGenreOnly(false);

    (async () => {
      try {
        const res = await fetchMovieList({
          category: genreSlug || undefined,
          country: countrySlug || undefined,
          page: 1,
          limit: 20,
        });
        let rawItems = res.items ?? [];
        let usedGenreOnly = false;

        if (rawItems.length < 4 && genreSlug && countrySlug) {
          const fallbackRes = await fetchMovieList({
            category: genreSlug,
            page: 1,
            limit: 20,
          });
          if ((fallbackRes.items ?? []).length >= rawItems.length) {
            rawItems = fallbackRes.items ?? [];
            usedGenreOnly = true;
          }
        }

        if (cancelled) return;
        const fresh = rawItems.filter((m) => !watchedSlugs.has(m.slug));
        setItems(fresh.length >= 6 ? fresh : rawItems);
        setFallbackToGenreOnly(usedGenreOnly);
      } catch {
        if (!cancelled) setItems([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // Keep stable dependency on top preference slugs rather than every 5s tick
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasPreference, genreSlug, countrySlug]);

  if (!hasPreference) return null;
  if (!loading && items.length === 0) return null;

  const labelParts = [
    topGenre?.name,
    !fallbackToGenreOnly ? topCountry?.name : undefined,
  ].filter(Boolean);

  const title = `${t.rows.forYouPrefix} ${labelParts.join(' • ')}`;

  const params = new URLSearchParams();
  if (genreSlug) params.set('category', genreSlug);
  if (countrySlug && !fallbackToGenreOnly) params.set('country', countrySlug);
  const viewAllTo = `/browse?${params.toString()}`;

  return (
    <MovieRow
      title={title}
      movies={items}
      loading={loading}
      error={null}
      viewAllTo={viewAllTo}
    />
  );
}
