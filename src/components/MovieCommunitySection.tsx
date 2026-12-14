import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Heart,
  Loader2,
  LogIn,
  MessageSquare,
  Send,
  Star,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import {
  deleteMovieComment,
  fetchMovieComments,
  fetchMovieRating,
  postMovieComment,
  submitMovieRating,
  toggleMovieCommentLike,
  type MovieComment,
  type RatingSummary,
} from '../services/community';

interface MovieCommunitySectionProps {
  slug: string;
  episodeName?: string;
}

const STAR_VALUES = [1, 2, 3, 4, 5] as const;

function formatRelativeTime(timestampMs: number, lang: 'vi' | 'en'): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 45) return lang === 'vi' ? 'Vừa xong' : 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return lang === 'vi' ? `${diffMin} phút trước` : `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return lang === 'vi' ? `${diffHours} giờ trước` : `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return lang === 'vi' ? `${diffDays} ngày trước` : `${diffDays}d ago`;
  return new Date(timestampMs).toLocaleDateString(lang === 'vi' ? 'vi-VN' : 'en-US');
}

export function MovieCommunitySection({ slug, episodeName }: MovieCommunitySectionProps) {
  const { user, openAuthModal } = useAuth();
  const { t, lang } = useLanguage();

  const [rating, setRating] = useState<RatingSummary>({
    avgScore: 0,
    ratingCount: 0,
    distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    userScore: null,
  });
  const [hoverStar, setHoverStar] = useState<number>(0);
  const [ratingBusy, setRatingBusy] = useState(false);

  const [comments, setComments] = useState<MovieComment[]>([]);
  const [totalComments, setTotalComments] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [sort, setSort] = useState<'newest' | 'top'>('newest');
  const [commentsLoading, setCommentsLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [content, setContent] = useState('');
  const [tagEpisode, setTagEpisode] = useState(Boolean(episodeName));
  const [posting, setPosting] = useState(false);
  const [actionError, setActionError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    setTagEpisode(Boolean(episodeName));
  }, [episodeName, slug]);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const timer = window.setTimeout(() => setConfirmDeleteId(null), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmDeleteId]);

  useEffect(() => {
    if (!slug) return;
    const controller = new AbortController();
    fetchMovieRating(slug, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setRating(res);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [slug, user?.id]);

  const loadComments = useCallback(
    async (offsetVal = 0, append = false, signal?: AbortSignal) => {
      if (append) setLoadingMore(true);
      else setCommentsLoading(true);
      try {
        const res = await fetchMovieComments(
          { slug, sort, limit: 15, offset: offsetVal },
          signal
        );
        if (signal?.aborted) return;
        setComments((prev) => (append ? [...prev, ...res.items] : res.items));
        setTotalComments(res.total);
        setHasMore(res.hasMore);
      } catch {
        // Ignore transient/abort errors
      } finally {
        if (!signal?.aborted) {
          setCommentsLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [slug, sort]
  );

  useEffect(() => {
    if (!slug) return;
    const controller = new AbortController();
    void loadComments(0, false, controller.signal);
    return () => controller.abort();
  }, [slug, sort, user?.id, loadComments]);

  const handleRate = async (score: number) => {
    if (!user) {
      openAuthModal('login', t.community.loginToRate);
      return;
    }
    if (ratingBusy) return;
    const targetScore = rating.userScore === score ? 0 : score;
    setRatingBusy(true);
    setActionError('');
    try {
      const updated = await submitMovieRating(slug, targetScore);
      setRating(updated);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t.community.genericError);
    } finally {
      setRatingBusy(false);
    }
  };

  const handleSubmitComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      openAuthModal('login', t.community.loginToComment);
      return;
    }
    const clean = content.trim();
    if (clean.length < 2) {
      setActionError(t.community.commentTooShort);
      return;
    }
    if (posting) return;

    setPosting(true);
    setActionError('');
    try {
      const created = await postMovieComment({
        slug,
        episodeName: tagEpisode && episodeName ? episodeName : '',
        content: clean,
      });
      setContent('');
      setComments((prev) => [created, ...prev]);
      setTotalComments((n) => n + 1);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t.community.genericError);
    } finally {
      setPosting(false);
    }
  };

  const handleToggleLike = async (commentId: string) => {
    if (!user) {
      openAuthModal('login', t.community.loginToLike);
      return;
    }
    try {
      const res = await toggleMovieCommentLike(commentId);
      setComments((prev) =>
        prev.map((item) =>
          item.id === commentId
            ? { ...item, likedByMe: res.liked, likesCount: res.likesCount }
            : item
        )
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t.community.genericError);
    }
  };

  const handleDelete = async (commentId: string) => {
    if (confirmDeleteId !== commentId) {
      setConfirmDeleteId(commentId);
      return;
    }
    setConfirmDeleteId(null);
    try {
      await deleteMovieComment(commentId);
      setComments((prev) => prev.filter((item) => item.id !== commentId));
      setTotalComments((n) => Math.max(0, n - 1));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t.community.genericError);
    }
  };

  const activeStarDisplay = hoverStar || rating.userScore || 0;

  return (
    <section className="mt-6 space-y-4">
      {/* Ratings Card */}
      <div className="rounded-xl border border-white/10 bg-[#11131A] p-4 sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-4 sm:gap-6">
            <div className="flex items-center gap-3">
              <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-amber-400/25 bg-amber-500/10">
                <Star className="h-7 w-7 fill-amber-400 text-amber-400" />
              </div>
              <div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl sm:text-3xl font-extrabold text-white">
                    {rating.ratingCount > 0 ? rating.avgScore.toFixed(1) : '—'}
                  </span>
                  <span className="text-xs font-semibold text-neutral-400">/ 5</span>
                </div>
                <p className="text-xs text-neutral-400">
                  {rating.ratingCount > 0
                    ? `${rating.ratingCount.toLocaleString()} ${t.community.ratingsCountSuffix}`
                    : t.community.noRatingsYet}
                </p>
              </div>
            </div>

            <div className="hidden sm:block h-10 w-px bg-white/10" />

            <div>
              <p className="mb-1.5 text-xs font-semibold text-neutral-300">
                {rating.userScore
                  ? `${t.community.yourRatingPrefix} ${rating.userScore}★`
                  : t.community.ratePrompt}
              </p>
              <div
                className="flex items-center gap-1.5"
                onMouseLeave={() => setHoverStar(0)}
              >
                {STAR_VALUES.map((star) => {
                  const filled = star <= activeStarDisplay;
                  return (
                    <button
                      key={star}
                      type="button"
                      disabled={ratingBusy}
                      onMouseEnter={() => setHoverStar(star)}
                      onClick={() => void handleRate(star)}
                      aria-label={`${star} ${t.community.starUnit}`}
                      className="rounded-md p-1 transition-transform hover:scale-110 disabled:opacity-60 cursor-pointer"
                    >
                      <Star
                        className={`h-6 w-6 transition-colors ${
                          filled
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-neutral-600 hover:text-amber-300/70'
                        }`}
                      />
                    </button>
                  );
                })}
                {rating.userScore && (
                  <button
                    type="button"
                    disabled={ratingBusy}
                    onClick={() => void handleRate(rating.userScore!)}
                    className="ml-2 text-[11px] font-medium text-neutral-400 hover:text-red-300 cursor-pointer"
                  >
                    {t.community.clearRating}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* 5->1 star distribution */}
          <div className="w-full max-w-xs space-y-1">
            {[5, 4, 3, 2, 1].map((star) => {
              const count = rating.distribution[star as 1 | 2 | 3 | 4 | 5] || 0;
              const pct =
                rating.ratingCount > 0 ? Math.round((count / rating.ratingCount) * 100) : 0;
              return (
                <div key={star} className="flex items-center gap-2 text-[11px] text-neutral-400">
                  <span className="w-5 text-right font-semibold text-neutral-300">{star}★</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-amber-400 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="w-7 text-right tabular-nums">{count}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Comments Card */}
      <div className="rounded-xl border border-white/10 bg-[#11131A] p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-sky-400" />
            <h2 className="text-base sm:text-lg font-bold text-white">
              {t.community.commentsTitle} ({totalComments.toLocaleString()})
            </h2>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-black/35 p-1">
            <button
              type="button"
              onClick={() => setSort('newest')}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                sort === 'newest'
                  ? 'bg-white text-black font-bold'
                  : 'text-neutral-300 hover:text-white'
              }`}
            >
              {t.community.sortNewest}
            </button>
            <button
              type="button"
              onClick={() => setSort('top')}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                sort === 'top'
                  ? 'bg-white text-black font-bold'
                  : 'text-neutral-300 hover:text-white'
              }`}
            >
              {t.community.sortTop}
            </button>
          </div>
        </div>

        {/* Composer or Login Prompt */}
        {user ? (
          <form onSubmit={handleSubmitComment} className="mb-6 space-y-3">
            <div className="flex items-start gap-3">
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-extrabold text-black"
                style={{ backgroundColor: user.avatarColor }}
              >
                {user.displayName.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <textarea
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder={t.community.commentPlaceholder}
                  rows={3}
                  maxLength={500}
                  className="w-full resize-none rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-neutral-500 outline-none focus:border-white/35 select-text"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    {episodeName && (
                      <label className="inline-flex items-center gap-1.5 text-xs text-neutral-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={tagEpisode}
                          onChange={(e) => setTagEpisode(e.target.checked)}
                          className="rounded border-white/30 bg-black/50 accent-emerald-400"
                        />
                        <span>
                          {t.community.tagEpisodePrefix} <strong>{episodeName}</strong>
                        </span>
                      </label>
                    )}
                    <span className="text-[11px] text-neutral-500">
                      {content.length}/500
                    </span>
                  </div>

                  <button
                    type="submit"
                    disabled={posting || content.trim().length < 2}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs sm:text-sm font-bold text-black transition hover:bg-neutral-200 disabled:opacity-50 cursor-pointer"
                  >
                    {posting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    <span>{t.community.submitComment}</span>
                  </button>
                </div>
              </div>
            </div>
          </form>
        ) : (
          <div className="mb-6 flex flex-col gap-3 rounded-xl border border-white/10 bg-black/30 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs sm:text-sm text-neutral-300">
              {t.community.guestPrompt}
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openAuthModal('login', t.community.loginToComment)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-bold text-black hover:bg-neutral-200 cursor-pointer"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>{t.auth.loginTab}</span>
              </button>
              <button
                type="button"
                onClick={() => openAuthModal('register', t.community.loginToComment)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/15 cursor-pointer"
              >
                <span>{t.auth.registerTab}</span>
              </button>
            </div>
          </div>
        )}

        {actionError && (
          <div className="mb-4 rounded-lg border border-red-500/35 bg-red-500/15 px-3.5 py-2 text-xs font-medium text-red-200">
            {actionError}
          </div>
        )}

        {/* Comment List */}
        {commentsLoading ? (
          <div className="flex items-center justify-center py-8 text-xs text-neutral-400 gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>{t.community.loadingComments}</span>
          </div>
        ) : comments.length === 0 ? (
          <p className="py-8 text-center text-xs sm:text-sm text-neutral-400">
            {t.community.emptyComments}
          </p>
        ) : (
          <div className="space-y-4">
            {comments.map((item) => (
              <div
                key={item.id}
                className="flex items-start gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3.5"
              >
                <div
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-extrabold text-black"
                  style={{ backgroundColor: item.avatarColor }}
                >
                  {item.displayName.charAt(0).toUpperCase()}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-xs sm:text-sm font-bold text-white">
                      {item.displayName}
                    </span>
                    <span className="text-[11px] text-neutral-500">@{item.username}</span>
                    {item.episodeName && (
                      <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300 ring-1 ring-sky-400/25">
                        {item.episodeName}
                      </span>
                    )}
                    <span className="text-[11px] text-neutral-500">
                      • {formatRelativeTime(item.createdAt, lang)}
                    </span>
                  </div>

                  <p className="mt-1.5 whitespace-pre-wrap break-words text-xs sm:text-sm leading-relaxed text-neutral-200 select-text">
                    {item.content}
                  </p>

                  <div className="mt-2.5 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void handleToggleLike(item.id)}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition cursor-pointer ${
                        item.likedByMe
                          ? 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/30'
                          : 'bg-white/[0.04] text-neutral-400 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <Heart
                        className={`h-3.5 w-3.5 ${item.likedByMe ? 'fill-current' : ''}`}
                      />
                      <span>{item.likesCount}</span>
                    </button>

                    {item.isOwner && (
                      <button
                        type="button"
                        onClick={() => void handleDelete(item.id)}
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition cursor-pointer ${
                          confirmDeleteId === item.id
                            ? 'bg-red-500/20 text-red-200 ring-1 ring-red-400/40'
                            : 'text-neutral-500 hover:bg-red-500/10 hover:text-red-300'
                        }`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>
                          {confirmDeleteId === item.id
                            ? t.community.confirmDelete
                            : t.community.deleteComment}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}

            {hasMore && (
              <div className="pt-2 text-center">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => void loadComments(comments.length, true)}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-neutral-200 hover:bg-white/10 disabled:opacity-50 cursor-pointer"
                >
                  {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{t.community.loadMore}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
