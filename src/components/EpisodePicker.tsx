import { useEffect, useMemo, useState } from 'react';
import { ArrowUpDown, Search } from 'lucide-react';
import type { EpisodeItem, EpisodeServer } from '../types/movie';

interface EpisodePickerProps {
  servers: EpisodeServer[];
  activeServerIndex?: number;
  activeEpisodeSlug?: string;
  onSelectEpisode: (episode: EpisodeItem, serverIndex: number) => void;
  onServerChange?: (serverIndex: number) => void;
}

const CHUNK_SIZE = 50;

export function EpisodePicker({
  servers,
  activeServerIndex = 0,
  activeEpisodeSlug,
  onSelectEpisode,
  onServerChange,
}: EpisodePickerProps) {
  const safeServerIndex = activeServerIndex < servers.length ? activeServerIndex : 0;
  const [selectedServer, setSelectedServer] = useState(safeServerIndex);
  const [chunkIndex, setChunkIndex] = useState(0);
  const [filterText, setFilterText] = useState('');
  const [descending, setDescending] = useState(false);

  useEffect(() => {
    setSelectedServer(safeServerIndex);
  }, [safeServerIndex]);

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

  // Auto-select chunk containing the active episode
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
      <div className="rounded-lg border border-white/10 bg-white/5 p-4 text-sm text-neutral-400">
        Phim hiện chưa có danh sách tập phát sóng.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Server tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {servers.map((srv, idx) => {
            const active = idx === selectedServer;
            return (
              <button
                key={`${srv.server_name}-${idx}`}
                type="button"
                onClick={() => {
                  setSelectedServer(idx);
                  onServerChange?.(idx);
                }}
                className={`rounded-full px-3.5 py-1.5 text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 font-bold shadow-md shadow-cyan-500/20'
                    : 'bg-white/10 text-neutral-300 hover:bg-white/20 hover:text-white'
                }`}
              >
                {srv.server_name} ({srv.server_data.length})
              </button>
            );
          })}
        </div>

        {/* Search + Sort */}
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Tìm tập..."
              className="w-32 sm:w-40 rounded-md border border-cyan-400/20 bg-[#070B12]/70 py-1.5 pl-8 pr-2.5 text-xs text-white placeholder-neutral-500 outline-none focus:border-cyan-400"
            />
          </div>

          <button
            type="button"
            onClick={() => setDescending((v) => !v)}
            title="Đảo thứ tự tập"
            className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-neutral-300 hover:bg-white/15 hover:text-white cursor-pointer"
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
            <span>{descending ? 'Mới nhất' : 'Từ tập 1'}</span>
          </button>
        </div>
      </div>

      {/* 50-episode chunk tabs for long Donghua series (200-400+ eps) */}
      {!filterText.trim() && chunks.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {chunks.map((chunk, idx) => {
            const active = idx === chunkIndex;
            return (
              <button
                key={chunk.label}
                type="button"
                onClick={() => setChunkIndex(idx)}
                className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-white text-black'
                    : 'bg-white/10 text-neutral-300 hover:bg-white/20 hover:text-white'
                }`}
              >
                {chunk.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Episode buttons grid */}
      <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 gap-2 max-h-[320px] overflow-y-auto pr-1">
        {displayedEpisodes.length === 0 ? (
          <p className="col-span-full py-4 text-center text-xs text-neutral-400">
            Không tìm thấy tập phù hợp với "{filterText}".
          </p>
        ) : (
          displayedEpisodes.map((ep) => {
            const active = ep.slug === activeEpisodeSlug && selectedServer === safeServerIndex;
            return (
              <button
                key={`${selectedServer}-${ep.slug}`}
                type="button"
                onClick={() => onSelectEpisode(ep, selectedServer)}
                className={`truncate rounded-lg px-2.5 py-2 text-xs sm:text-sm font-medium transition-all cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 font-bold ring-2 ring-cyan-400/50'
                    : 'bg-[#0E1726] text-neutral-200 hover:bg-[#162338] hover:text-white'
                }`}
                title={ep.filename || ep.name}
              >
                {ep.name}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
