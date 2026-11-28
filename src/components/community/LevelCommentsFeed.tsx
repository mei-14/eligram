import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  addThreadComment,
  CommunityCommentEntry,
  deleteOwnThreadComment,
  fetchThreadComments,
  getCachedThreadComments,
  getSavedCreatorNickname,
  getSavedPlayerNickname,
  savePlayerNickname,
  toggleThreadCommentLike,
} from '../../services/communityService';
import { ThumbsUp, SendHorizontal, CornerDownRight } from 'lucide-react';

interface LevelCommentsFeedProps {
  levelDbId: string;
  compact?: boolean;
  onCommentsCountChange?: (count: number) => void;
}

const AVATAR_COLORS = [
  'bg-teal-600',
  'bg-sky-600',
  'bg-indigo-600',
  'bg-violet-600',
  'bg-rose-600',
  'bg-amber-600',
  'bg-emerald-600',
];

function avatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(
    0,
    Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
  );
  if (diffSec < 45) return 'Just now';
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  const days = Math.floor(hr / 24);
  if (days < 7) return `${days}d`;
  const weeks = Math.floor(days / 7);
  return `${weeks}w`;
}

export const LevelCommentsFeed: React.FC<LevelCommentsFeedProps> = ({
  levelDbId,
  compact = false,
  onCommentsCountChange,
}) => {
  const [items, setItems] = useState<CommunityCommentEntry[]>(
    () => getCachedThreadComments(levelDbId) ?? []
  );
  const [loading, setLoading] = useState<boolean>(
    () => getCachedThreadComments(levelDbId) === null
  );
  const [errorMsg, setErrorMsg] = useState<string>('');

  const [displayName, setDisplayName] = useState<string>(
    () => getSavedPlayerNickname() || getSavedCreatorNickname() || ''
  );
  const [editingName, setEditingName] = useState<boolean>(
    () => !(getSavedPlayerNickname() || getSavedCreatorNickname())
  );

  // Top-level composer
  const [draftBody, setDraftBody] = useState<string>('');
  const [draftSpoiler, setDraftSpoiler] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Active inline reply composer
  const [replyTarget, setReplyTarget] = useState<{
    rootId: number;
    replyToAuthor: string;
  } | null>(null);
  const [replyBody, setReplyBody] = useState<string>('');
  const [submittingReply, setSubmittingReply] = useState<boolean>(false);
  const replyInputRef = useRef<HTMLInputElement | null>(null);

  // Expanded threads & unblurred spoilers
  const [expandedThreads, setExpandedThreads] = useState<Set<number>>(
    () => new Set()
  );
  const [revealedSpoilers, setRevealedSpoilers] = useState<Set<number>>(
    () => new Set()
  );

  useEffect(() => {
    let cancelled = false;
    const cached = getCachedThreadComments(levelDbId);
    if (cached !== null) {
      setItems(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    fetchThreadComments(levelDbId)
      .then((list) => {
        if (!cancelled) {
          setItems(list);
          onCommentsCountChange?.(list.length);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [levelDbId]);

  const { roots, repliesByRoot } = useMemo(() => {
    const rootList: CommunityCommentEntry[] = [];
    const map = new Map<number, CommunityCommentEntry[]>();
    for (const c of items) {
      if (c.parentId === null) {
        rootList.push(c);
      } else {
        const arr = map.get(c.parentId) ?? [];
        arr.push(c);
        map.set(c.parentId, arr);
      }
    }
    rootList.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    return { roots: rootList, repliesByRoot: map };
  }, [items]);

  const ensureValidName = (): string | null => {
    const trimmed = displayName.trim();
    if (trimmed.length < 2 || trimmed.length > 24) {
      setEditingName(true);
      setErrorMsg('Enter a display name (2–24 characters) first.');
      return null;
    }
    savePlayerNickname(trimmed);
    setEditingName(false);
    return trimmed;
  };

  const handleSubmitMain = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draftBody.trim();
    if (!text) return;
    const author = ensureValidName();
    if (!author) return;

    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await addThreadComment({
        levelDbId,
        parentId: null,
        authorName: author,
        body: text,
        isSpoiler: draftSpoiler,
      });
      setItems((prev) => [...prev, res.comment]);
      onCommentsCountChange?.(res.commentsCount);
      setDraftBody('');
      setDraftSpoiler(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not post comment.');
    } finally {
      setSubmitting(false);
    }
  };

  const openReplyBox = (rootId: number, authorName: string, isSubReply: boolean) => {
    setReplyTarget({ rootId, replyToAuthor: authorName });
    setReplyBody(isSubReply ? `@${authorName} ` : '');
    setExpandedThreads((prev) => new Set(prev).add(rootId));
    setTimeout(() => replyInputRef.current?.focus(), 20);
  };

  const handleSubmitReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyTarget) return;
    const text = replyBody.trim();
    if (!text) return;
    const author = ensureValidName();
    if (!author) return;

    setSubmittingReply(true);
    setErrorMsg('');
    try {
      const res = await addThreadComment({
        levelDbId,
        parentId: replyTarget.rootId,
        authorName: author,
        body: text,
        isSpoiler: false,
      });
      setItems((prev) => [...prev, res.comment]);
      onCommentsCountChange?.(res.commentsCount);
      setReplyBody('');
      setReplyTarget(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not post reply.');
    } finally {
      setSubmittingReply(false);
    }
  };

  const handleToggleLike = async (comment: CommunityCommentEntry) => {
    const optimisticLiked = !comment.likedByMe;
    const optimisticCount = Math.max(
      0,
      comment.likesCount + (optimisticLiked ? 1 : -1)
    );
    setItems((prev) =>
      prev.map((c) =>
        c.id === comment.id
          ? { ...c, likedByMe: optimisticLiked, likesCount: optimisticCount }
          : c
      )
    );
    try {
      const res = await toggleThreadCommentLike(comment.id);
      setItems((prev) =>
        prev.map((c) =>
          c.id === comment.id
            ? { ...c, likedByMe: res.liked, likesCount: res.likesCount }
            : c
        )
      );
    } catch {
      setItems((prev) =>
        prev.map((c) => (c.id === comment.id ? comment : c))
      );
    }
  };

  const handleDeleteOwn = async (comment: CommunityCommentEntry) => {
    try {
      const res = await deleteOwnThreadComment({
        commentId: comment.id,
        levelDbId,
      });
      setItems((prev) =>
        prev.filter((c) => c.id !== comment.id && c.parentId !== comment.id)
      );
      onCommentsCountChange?.(res.commentsCount);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete comment.');
    }
  };

  const toggleSpoilerReveal = (id: number) => {
    setRevealedSpoilers((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderBubble = (
    c: CommunityCommentEntry,
    rootId: number,
    isReply: boolean
  ) => {
    const hiddenSpoiler = c.isSpoiler && !revealedSpoilers.has(c.id);

    return (
      <div key={c.id} className="flex items-start gap-2.5">
        {/* Avatar Circle */}
        <div
          className={`${
            isReply ? 'w-6 h-6 text-[10px]' : 'w-8 h-8 text-xs'
          } rounded-full ${avatarColor(
            c.authorName
          )} text-white font-bold flex items-center justify-center shrink-0 mt-0.5 select-none`}
        >
          {initials(c.authorName)}
        </div>

        <div className="flex-1 min-w-0">
          {/* Bubble + Side-Docked Reaction Pill (never overlaps Like/Reply below!) */}
          <div className="inline-flex items-end max-w-full">
            <div className="rounded-2xl bg-[var(--paper-elevated)] px-3.5 py-2 min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-bold text-[var(--ink-primary)] leading-tight">
                  {c.authorName}
                </span>
                {c.isCreator && (
                  <span className="px-1.5 py-0.2 rounded bg-sky-500/15 text-sky-600 dark:text-sky-400 text-[10px] font-bold">
                    Author
                  </span>
                )}
                {c.isSpoiler && (
                  <span className="px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[10px] font-semibold">
                    Spoiler
                  </span>
                )}
              </div>

              <p className="text-xs leading-relaxed break-words mt-1">
                <span
                  onClick={c.isSpoiler ? () => toggleSpoilerReveal(c.id) : undefined}
                  title={
                    c.isSpoiler
                      ? hiddenSpoiler
                        ? 'Spoiler — click to reveal'
                        : 'Click to hide spoiler'
                      : undefined
                  }
                  className={
                    c.isSpoiler
                      ? hiddenSpoiler
                        ? 'inline rounded px-1.5 py-0.5 bg-stone-700 dark:bg-zinc-500 text-transparent select-none cursor-pointer hover:bg-stone-600 dark:hover:bg-zinc-400 transition-colors'
                        : 'inline rounded px-1.5 py-0.5 bg-stone-500/15 text-[var(--ink-primary)] cursor-pointer transition-colors'
                      : 'text-[var(--ink-primary)]'
                  }
                >
                  {c.body}
                </span>
              </p>
            </div>

            {c.likesCount > 0 && (
              <div className="-ml-1.5 mb-1 z-10 shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[var(--paper-surface)] border border-[var(--paper-border)] shadow-sm text-[10px] font-semibold text-[var(--ink-primary)]">
                <span className="w-3.5 h-3.5 rounded-full bg-sky-500 text-white inline-flex items-center justify-center">
                  <ThumbsUp className="w-2 h-2 fill-current" />
                </span>
                <span>{c.likesCount}</span>
              </div>
            )}
          </div>

          {/* Action Links Row: Time · Like · Reply · Delete */}
          <div className="flex items-center gap-4 pl-3 pt-1 text-[11px]">
            <span className="text-[var(--ink-muted)]">
              {formatRelativeTime(c.createdAt)}
            </span>
            <button
              type="button"
              onClick={() => handleToggleLike(c)}
              className={`font-bold hover:underline transition ${
                c.likedByMe
                  ? 'text-sky-600 dark:text-sky-400'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              Like
            </button>
            <button
              type="button"
              onClick={() => openReplyBox(rootId, c.authorName, isReply)}
              className="font-bold text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:underline transition"
            >
              Reply
            </button>
            {c.isMe && (
              <button
                type="button"
                onClick={() => handleDeleteOwn(c)}
                className="font-semibold text-[var(--ink-muted)] hover:text-rose-600 hover:underline transition"
              >
                Delete
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3 text-left">
      {/* Subtle Top Utility Row: Display Name + Minimal Spoiler Switch */}
      <div className="flex items-center justify-between gap-2 text-[11px] px-0.5">
        {editingName ? (
          <div className="flex items-center gap-1.5 flex-1 min-w-0">
            <span className="text-[var(--ink-muted)] shrink-0">Name:</span>
            <input
              type="text"
              maxLength={24}
              placeholder="Enter your name..."
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              onBlur={() => {
                if (displayName.trim().length >= 2) {
                  savePlayerNickname(displayName.trim());
                  setEditingName(false);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && displayName.trim().length >= 2) {
                  e.preventDefault();
                  savePlayerNickname(displayName.trim());
                  setEditingName(false);
                }
              }}
              className="flex-1 min-w-0 px-2.5 py-1 rounded-full bg-[var(--paper-elevated)] border border-[var(--paper-border)] text-xs font-semibold outline-none focus:border-sky-500"
            />
            {displayName.trim().length >= 2 && (
              <button
                type="button"
                onClick={() => {
                  savePlayerNickname(displayName.trim());
                  setEditingName(false);
                }}
                className="px-2.5 py-1 rounded-full bg-sky-600 text-white font-bold shrink-0"
              >
                Done
              </button>
            )}
          </div>
        ) : (
          <div className="text-[var(--ink-muted)] truncate">
            Commenting as{' '}
            <strong className="text-[var(--ink-primary)]">
              {displayName.trim()}
            </strong>{' '}
            ·{' '}
            <button
              type="button"
              onClick={() => setEditingName(true)}
              className="text-sky-600 dark:text-sky-400 font-semibold hover:underline"
            >
              Change
            </button>
          </div>
        )}

        {/* Clean Mini Switch Outside the Input Box */}
        <label
          className="inline-flex items-center gap-1.5 cursor-pointer select-none shrink-0 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition"
          title="Hide comment text behind a Reddit-style spoiler bar until clicked"
        >
          <span>Mark as spoiler</span>
          <button
            type="button"
            role="switch"
            aria-checked={draftSpoiler}
            onClick={() => setDraftSpoiler((s) => !s)}
            className={`relative w-7 h-4 rounded-full transition-colors ${
              draftSpoiler
                ? 'bg-sky-600'
                : 'bg-stone-300 dark:bg-zinc-700'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-3 h-3 rounded-full bg-white shadow transition-transform ${
                draftSpoiler ? 'translate-x-3' : 'translate-x-0'
              }`}
            />
          </button>
        </label>
      </div>

      {/* Clean Facebook Pill Composer */}
      <form onSubmit={handleSubmitMain} className="flex items-center gap-2">
        <div
          className={`w-8 h-8 rounded-full ${avatarColor(
            displayName || 'Player'
          )} text-white text-xs font-bold flex items-center justify-center shrink-0 select-none`}
        >
          {initials(displayName || 'P')}
        </div>
        <div className="flex-1 flex items-center gap-1 rounded-full bg-[var(--paper-elevated)] border border-[var(--paper-border)] pl-4 pr-1.5 py-1.5 focus-within:border-sky-500 transition">
          <input
            type="text"
            maxLength={280}
            placeholder={
              draftSpoiler ? 'Write a spoiler comment...' : 'Write a comment...'
            }
            value={draftBody}
            onChange={(e) => setDraftBody(e.target.value)}
            className="flex-1 min-w-0 bg-transparent text-xs outline-none placeholder:text-[var(--ink-muted)]"
          />
          <button
            type="submit"
            disabled={submitting || !draftBody.trim()}
            className="p-1.5 rounded-full text-sky-600 dark:text-sky-400 hover:bg-sky-500/15 disabled:opacity-30 transition"
            title="Post comment"
          >
            <SendHorizontal className="w-4 h-4" />
          </button>
        </div>
      </form>

      {errorMsg && (
        <p className="text-[11px] text-rose-600 font-medium pl-10">{errorMsg}</p>
      )}

      {/* Threaded Comments List */}
      <div
        className={`space-y-3.5 overflow-y-auto pr-1 ${
          compact ? 'max-h-56' : 'max-h-[55vh]'
        }`}
      >
        {loading ? (
          <div className="py-6 text-center text-xs text-[var(--ink-muted)]">
            Loading comments...
          </div>
        ) : roots.length === 0 ? (
          <div className="py-6 text-center text-xs text-[var(--ink-muted)]">
            No comments yet. Be the first to comment!
          </div>
        ) : (
          roots.map((root) => {
            const replies = repliesByRoot.get(root.id) ?? [];
            const isExpanded = expandedThreads.has(root.id);
            const visibleReplies =
              isExpanded || replies.length <= 2 ? replies : replies.slice(0, 1);
            const hiddenCount = replies.length - visibleReplies.length;
            const isReplyingHere = replyTarget?.rootId === root.id;

            return (
              <div key={root.id} className="space-y-2">
                {renderBubble(root, root.id, false)}

                {/* Indented Reply Thread */}
                {(replies.length > 0 || isReplyingHere) && (
                  <div className="ml-9 pl-3 border-l-2 border-[var(--paper-border)] space-y-2.5">
                    {visibleReplies.map((rep) =>
                      renderBubble(rep, root.id, true)
                    )}

                    {hiddenCount > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedThreads((prev) =>
                            new Set(prev).add(root.id)
                          )
                        }
                        className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:underline pl-1"
                      >
                        <CornerDownRight className="w-3 h-3" />
                        View {hiddenCount} more{' '}
                        {hiddenCount === 1 ? 'reply' : 'replies'}
                      </button>
                    )}

                    {/* Inline Reply Pill Composer */}
                    {isReplyingHere && (
                      <form
                        onSubmit={handleSubmitReply}
                        className="flex items-center gap-2 pt-0.5"
                      >
                        <div
                          className={`w-6 h-6 rounded-full ${avatarColor(
                            displayName || 'Player'
                          )} text-white text-[10px] font-bold flex items-center justify-center shrink-0`}
                        >
                          {initials(displayName || 'P')}
                        </div>
                        <div className="flex-1 flex items-center gap-1 rounded-full bg-[var(--paper-elevated)] border border-sky-500/50 pl-3 pr-1 py-0.5">
                          <input
                            ref={replyInputRef}
                            type="text"
                            maxLength={280}
                            placeholder={`Reply to ${replyTarget.replyToAuthor}...`}
                            value={replyBody}
                            onChange={(e) => setReplyBody(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') setReplyTarget(null);
                            }}
                            className="flex-1 min-w-0 bg-transparent text-xs outline-none"
                          />
                          <button
                            type="submit"
                            disabled={submittingReply || !replyBody.trim()}
                            className="p-1 rounded-full text-sky-600 dark:text-sky-400 hover:bg-sky-500/15 disabled:opacity-30"
                          >
                            <SendHorizontal className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
