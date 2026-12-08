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

interface UnifiedEpisode {
  ep: EpisodeItem;
  serverIndex: number;
  key: string;
}

const CHUNK_SIZE = 50;

function getEpisodeKey(ep: { slug?: string; name?: string }): string {
  const raw = `${ep.slug || ''} ${ep.name || ''}`.trim();
  const numMatch =
    raw.match(/(?:tập|tap|episode|ep|e)[\s._-]*(\d+)/i) ||
    (ep.name?.trim().match(/^(\d+)$/) ?? ep.slug?.trim().match(/^(\d+)$/));
  if (numMatch) {
    const n = Number.parseInt(numMatch[1], 10);
    if (Number.isFinite(n) && n > 0) return `num:${n}`;
  }
  return (ep.slug || ep.name || '').trim().toLowerCase();
}

export function EpisodePicker({
  servers,
  activeServerIndex = 0,
  activeEpisodeSlug,
  watchedEpisodeSlugs,
  onSelectEpisode,
}: EpisodePickerProps) {
  const safeServerIndex = activeServerIndex < servers.length ? activeServerIndex : 0;
  const [chunkIndex, setChunkIndex] = useState(0);
  const [filterText, setFilterText] = useState('');
  const [descending, setDescending] = useState(false);
  const { t } = useLanguage();

  const watchedSet = useMemo(() => {
    if (!watchedEpisodeSlugs) return new Set<string>();
    return watchedEpisodeSlugs instanceof Set
      ? watchedEpisodeSlugs
      : new Set(watchedEpisodeSlugs);
  }, [watchedEpisodeSlugs]);

  const watchedKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const s of watchedSet) {
      keys.add(s.toLowerCase());
      keys.add(getEpisodeKey({ slug: s, name: s }));
    }
    return keys;
  }, [watchedSet]);

  const unifiedEpisodes = useMemo<UnifiedEpisode[]>(() => {
    if (servers.length === 0) return [];
    const list: UnifiedEpisode[] = [];
    const seenKeys = new Set<string>();

    const primaryServer = servers[safeServerIndex];
    for (const ep of primaryServer?.server_data ?? []) {
      const key = getEpisodeKey(ep);
      if (key && !seenKeys.has(key)) {
        seenKeys.add(key);
        list.push({ ep, serverIndex: safeServerIndex, key });
      }
    }

    servers.forEach((srv, idx) => {
      if (idx === safeServerIndex) return;
      for (const ep of srv.server_data ?? []) {
        const key = getEpisodeKey(ep);
        if (key && !seenKeys.has(key)) {
          seenKeys.add(key);
          list.push({ ep, serverIndex: idx, key });
        }
      }
    });

    return list;
  }, [servers, safeServerIndex]);

  const chunks = useMemo(() => {
    const total = unifiedEpisodes.length;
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
  }, [unifiedEpisodes.length]);

  const activeKey = activeEpisodeSlug
    ? getEpisodeKey({ slug: activeEpisodeSlug, name: activeEpisodeSlug })
    : '';

  useEffect(() => {
    if (!activeEpisodeSlug || unifiedEpisodes.length === 0) {
      setChunkIndex(0);
      return;
    }
    const idx = unifiedEpisodes.findIndex(
      (entry) => entry.ep.slug === activeEpisodeSlug || (activeKey && entry.key === activeKey)
    );
    if (idx >= 0) {
      setChunkIndex(Math.floor(idx / CHUNK_SIZE));
    }
  }, [activeEpisodeSlug, activeKey, unifiedEpisodes]);

  const displayedEpisodes = useMemo(() => {
    const query = filterText.trim().toLowerCase();
    if (query) {
      const matched = unifiedEpisodes.filter(
        (entry) =>
          entry.ep.name.toLowerCase().includes(query) ||
          entry.ep.slug.toLowerCase().includes(query)
      );
      return descending ? [...matched].reverse() : matched;
    }

    const activeChunk = chunks[chunkIndex] ?? chunks[0];
    if (!activeChunk) return [];
    const slice = unifiedEpisodes.slice(activeChunk.start, activeChunk.end);
    return descending ? [...slice].reverse() : slice;
  }, [unifiedEpisodes, chunks, chunkIndex, filterText, descending]);

  if (servers.length === 0) {
    return (
      <div className="rounded-lg border border-white/10 bg-[#11131A] p-4 text-sm text-neutral-400">
        {t.episodes.none}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 sm:flex-none">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder={t.episodes.findPlaceholder}
            className="w-full sm:w-44 rounded-lg border border-white/15 bg-[#090A0F]/80 py-1.5 pl-8 pr-2.5 text-xs text-white placeholder-neutral-500 outline-none focus:border-white/40"
          />
        </div>

        <button
          type="button"
          onClick={() => setDescending((v) => !v)}
          title={t.episodes.reverseOrder}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-neutral-300 hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <ArrowUpDown className="h-3.5 w-3.5" />
          <span>{descending ? t.episodes.newest : t.episodes.fromEp1}</span>
        </button>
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
          displayedEpisodes.map((entry) => {
            const { ep, serverIndex, key } = entry;
            const active = Boolean(
              activeEpisodeSlug &&
                (ep.slug === activeEpisodeSlug || (activeKey && key === activeKey))
            );
            const isWatched =
              !active && (watchedSet.has(ep.slug) || watchedKeys.has(key));
            const baseTitle = ep.filename || ep.name;
            return (
              <button
                key={`${key}-${ep.slug}`}
                type="button"
                onClick={() => onSelectEpisode(ep, serverIndex)}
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
