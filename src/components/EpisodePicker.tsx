import { useEffect, useMemo, useState } from 'react';
import { ArrowUpDown, Check, Search } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import type { EpisodeItem, EpisodeServer } from '../types/movie';

interface EpisodePickerProps {
  servers: EpisodeServer[];
  activeServerIndex?: number;
  activeEpisodeSlug?: string;
  watchedEpisodeSlugs?: Set<string> | string[];
  onSelectEpisode: (episode: EpisodeItem, serverIndex: number) => void;
  onServerChange?: (serverIndex: number) => void;
}

const CHUNK_SIZE = 50;

export function EpisodePicker({
  servers,
  activeServerIndex = 0,
  activeEpisodeSlug,
  watchedEpisodeSlugs,
  onSelectEpisode,
  onServerChange,
}: EpisodePickerProps) {
  const safeServerIndex = activeServerIndex < servers.length ? activeServerIndex : 0;
  const [selectedServer, setSelectedServer] = useState(safeServerIndex);
  const [chunkIndex, setChunkIndex] = useState(0);
  const [filterText, setFilterText] = useState('');
  const [descending, setDescending] = useState(false);
  const { t } = useLanguage();

  useEffect(() => {
    setSelectedServer(safeServerIndex);
  }, [safeServerIndex]);

  const watchedSet = useMemo(() => {
    if (!watchedEpisodeSlugs) return new Set<string>();
    return watchedEpisodeSlugs instanceof Set
      ? watchedEpisodeSlugs
      : new Set(watchedEpisodeSlugs);
  }, [watchedEpisodeSlugs]);

  const currentServer = servers[selectedServer];
  const episodes = currentServer?.server_data ?? [];

  const chunks = useMemo(() => {
    const total = episodes.length;
    const list: { start: number; end: number; label: string }[] = [];
    for (let i = 0; i < total; i += CHUNK_SIZE) {
      const end = Math.min(i + CHUNK_SIZE, total);
      list.push({
        start: i,
        end,
        label: `${i + 1}–${end}`,
      });
    }
    return list;
  }, [episodes.length]);

  useEffect(() => {
    if (!activeEpisodeSlug || episodes.length === 0) {
      setChunkIndex(0);
      return;
    }
    const idx = episodes.findIndex((ep) => ep.slug === activeEpisodeSlug);
    if (idx >= 0) {
      setChunkIndex(Math.floor(idx / CHUNK_SIZE));
    }
  }, [activeEpisodeSlug, episodes]);

  const displayedEpisodes = useMemo(() => {
    const query = filterText.trim().toLowerCase();
    if (query) {
      const matched = episodes.filter(
        (ep) =>
          ep.name.toLowerCase().includes(query) ||
          ep.slug.toLowerCase().includes(query)
      );
      return descending ? [...matched].reverse() : matched;
    }

    const activeChunk = chunks[chunkIndex] ?? chunks[0];
    if (!activeChunk) return [];
    const slice = episodes.slice(activeChunk.start, activeChunk.end);
    return descending ? [...slice].reverse() : slice;
  }, [episodes, chunks, chunkIndex, filterText, descending]);

  if (servers.length === 0) {
    return (
      <div className="rounded-lg border border-white/10 bg-[#11131A] p-4 text-sm text-neutral-400">
        {t.episodes.none}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {servers.map((srv, idx) => {
            const active = idx === selectedServer;
            const is4k = /\b4k\b|2160p/i.test(srv.server_name);
            return (
              <button
                key={`${srv.server_name}-${idx}`}
                type="button"
                onClick={() => {
                  setSelectedServer(idx);
                  onServerChange?.(idx);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-white text-black font-bold'
                    : is4k
                      ? 'border border-amber-400/35 bg-amber-400/10 text-amber-200 hover:bg-amber-400/20 hover:text-white'
                      : 'bg-white/[0.06] text-neutral-300 hover:bg-white/15 hover:text-white'
                }`}
              >
                {is4k && (
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold leading-none tracking-wide ${
                      active
                        ? 'bg-amber-500 text-black'
                        : 'bg-amber-400 text-black'
                    }`}
                  >
                    4K
                  </span>
                )}
                <span>
                  {srv.server_name} ({srv.server_data.length})
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder={t.episodes.findPlaceholder}
              className="w-32 sm:w-40 rounded-lg border border-white/15 bg-[#090A0F]/80 py-1.5 pl-8 pr-2.5 text-xs text-white placeholder-neutral-500 outline-none focus:border-white/40"
            />
          </div>

          <button
            type="button"
            onClick={() => setDescending((v) => !v)}
            title={t.episodes.reverseOrder}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-neutral-300 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
            <span>{descending ? t.episodes.newest : t.episodes.fromEp1}</span>
          </button>
        </div>
      </div>

      {!filterText.trim() && chunks.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {chunks.map((chunk, idx) => {
            const active = idx === chunkIndex;
            return (
              <button
                key={chunk.label}
                type="button"
                onClick={() => setChunkIndex(idx)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-white text-black'
                    : 'bg-white/[0.06] text-neutral-300 hover:bg-white/15 hover:text-white'
                }`}
              >
                {chunk.label}
              </button>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 gap-2 max-h-[320px] overflow-y-auto pr-1">
        {displayedEpisodes.length === 0 ? (
          <p className="col-span-full py-4 text-center text-xs text-neutral-400">
            {t.episodes.noMatchPrefix} "{filterText}".
          </p>
        ) : (
          displayedEpisodes.map((ep) => {
            const active = ep.slug === activeEpisodeSlug && selectedServer === safeServerIndex;
            const isWatched = !active && watchedSet.has(ep.slug);
            const baseTitle = ep.filename || ep.name;
            return (
              <button
                key={`${selectedServer}-${ep.slug}`}
                type="button"
                onClick={() => onSelectEpisode(ep, selectedServer)}
                className={`flex items-center justify-center gap-1 rounded-lg px-2.5 py-2 text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-white text-black font-bold'
                    : isWatched
                      ? 'border border-emerald-500/25 bg-[#141720] text-neutral-400 hover:bg-[#232836] hover:text-white'
                      : 'bg-[#181B24] text-neutral-200 hover:bg-[#232836] hover:text-white'
                }`}
                title={isWatched ? `${baseTitle} • ${t.episodes.watchedLabel}` : baseTitle}
              >
                <span className="truncate">{ep.name}</span>
                {isWatched && <Check className="h-3 w-3 shrink-0 text-emerald-400" />}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
