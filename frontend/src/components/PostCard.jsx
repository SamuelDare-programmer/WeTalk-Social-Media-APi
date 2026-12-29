"use client";
import React, { useState, useEffect, useRef } from 'react';
import {
    Heart,
    MessageCircle,
    Repeat,
    Bookmark,
    MoreHorizontal,
    MapPin,
    Trash2,
    Link2,
    Quote,
    User,
    Loader2,
} from 'lucide-react';
import Link from 'next/link';
import MediaRenderer from './MediaRenderer';
import UserAvatar from './UserAvatar';
import Dialog from './ui/Dialog';
import { useToast } from './ui/ToastProvider';
import { formatCaptionWithHashtags } from '../utils/formatters';
import { getId, safeFormatDistanceToNow } from '../utils/ids';
import { extractApiError } from '../utils/errors';
import axios from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { motion, AnimatePresence } from 'framer-motion';

const CAPTION_TRUNCATE_LENGTH = 280;

const copyTextToClipboard = async (text) => {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return;
    }
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
};

const renderCaptionParts = (text) =>
    formatCaptionWithHashtags(text).map((part) => {
        if (part.type === 'hashtag') {
            const tag = part.text.replace(/^#+/, '');
            return (
                <Link
                    key={part.key}
                    href={`/explore?query=${encodeURIComponent(`#${tag}`)}&type=tag&tab=hashtags`}
                    className="text-text-accent font-semibold hover:underline"
                    onClick={(e) => e.stopPropagation()}
                >
                    {part.text}
                </Link>
            );
        }
        if (part.type === 'mention') {
            const handle = part.text.replace(/^@+/, '');
            return (
                <Link
                    key={part.key}
                    href={`/profile/${encodeURIComponent(handle)}`}
                    className="text-text-accent font-semibold hover:underline"
                    onClick={(e) => e.stopPropagation()}
                >
                    {part.text}
                </Link>
            );
        }
        return <React.Fragment key={part.key}>{part.text}</React.Fragment>;
    });

const PostCard = ({ post, onLike, onComment, onShare, onBookmark, onDelete, onMediaClick }) => {
    const { user } = useAuth();
    const toast = useToast();
    const postId = getId(post);

    const [isLiked, setIsLiked] = useState(Boolean(post.is_liked));
    const [likesCount, setLikesCount] = useState(post.likes_count || 0);
    const [shareCount, setShareCount] = useState(post.share_count || 0);
    const [isBookmarked, setIsBookmarked] = useState(Boolean(post.is_bookmarked));
    const [showHeartPop, setShowHeartPop] = useState(false);
    const [isExpanded, setIsExpanded] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);
    const [showShareMenu, setShowShareMenu] = useState(false);
    const [showQuoteModal, setShowQuoteModal] = useState(false);
    const [quoteCaption, setQuoteCaption] = useState('');
    const [isSharing, setIsSharing] = useState(false);
    const [showOptionsMenu, setShowOptionsMenu] = useState(false);

    const shareMenuRef = useRef(null);
    const optionsMenuRef = useRef(null);

    useEffect(() => {
        setIsLiked(Boolean(post.is_liked));
        setLikesCount(post.likes_count || 0);
        setIsBookmarked(Boolean(post.is_bookmarked));
        setShareCount(post.share_count || 0);
    }, [post.is_liked, post.likes_count, post.is_bookmarked, post.share_count, postId]);

    useEffect(() => {
        if (!showShareMenu && !showOptionsMenu) return undefined;

        const handleOutsideClick = (e) => {
            if (showShareMenu && shareMenuRef.current && !shareMenuRef.current.contains(e.target)) {
                setShowShareMenu(false);
            }
            if (showOptionsMenu && optionsMenuRef.current && !optionsMenuRef.current.contains(e.target)) {
                setShowOptionsMenu(false);
            }
        };

        const handleKeyDown = (e) => {
            if (e.key === 'Escape') {
                setShowShareMenu(false);
                setShowOptionsMenu(false);
            }
        };

        document.addEventListener('mousedown', handleOutsideClick);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleOutsideClick);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [showShareMenu, showOptionsMenu]);

    const author = post.author || {};
    const authorUsername = author.username || 'unknown';
    const authorName =
        `${author.first_name || ''} ${author.last_name || ''}`.trim() || authorUsername;
    const currentUserId = getId(user);
    const postOwnerId = String(post.owner_id || getId(author) || '');
    const isOwner = Boolean(currentUserId && postOwnerId && currentUserId === postOwnerId);

    const content = post.caption || post.content || '';
    const isLongCaption = content.length > CAPTION_TRUNCATE_LENGTH;
    const visibleContent =
        isLongCaption && !isExpanded
            ? `${content.slice(0, CAPTION_TRUNCATE_LENGTH).trimEnd()}…`
            : content;

    const locationId = getId(post.location);
    const originalPost = post.original_post || null;
    const originalAuthor = originalPost?.author || {};
    const originalUsername = originalAuthor.username || 'unknown';

    const getPostUrl = () => {
        if (typeof window === 'undefined') return '';
        return `${window.location.origin}/?post=${encodeURIComponent(postId)}`;
    };

    const handleLike = async () => {
        if (!postId) return;
        const nextIsLiked = !isLiked;
        setIsLiked(nextIsLiked);
        setLikesCount((prev) => (nextIsLiked ? prev + 1 : Math.max(0, prev - 1)));
        try {
            if (nextIsLiked) {
                await axios.post(`/posts/${postId}/likes`);
            } else {
                await axios.delete(`/posts/${postId}/likes`);
            }
            onLike?.(postId, nextIsLiked);
        } catch (err) {
            setIsLiked(!nextIsLiked);
            setLikesCount((prev) => (!nextIsLiked ? prev + 1 : Math.max(0, prev - 1)));
            toast.error(extractApiError(err, 'Could not update like.'));
        }
    };

    const handleBookmark = async () => {
        if (!postId) return;
        const nextIsBookmarked = !isBookmarked;
        setIsBookmarked(nextIsBookmarked);
        try {
            if (nextIsBookmarked) {
                await axios.post(`/posts/${postId}/bookmark`);
            } else {
                await axios.delete(`/posts/${postId}/bookmark`);
            }
            onBookmark?.(postId, nextIsBookmarked);
        } catch (err) {
            setIsBookmarked(!nextIsBookmarked);
            toast.error(extractApiError(err, 'Could not update bookmark.'));
        }
    };

    const handleRepost = async () => {
        if (!postId || isSharing) return;
        setShowShareMenu(false);
        setIsSharing(true);
        try {
            const res = await axios.post(`/posts/${postId}/share`, {});
            setShareCount((prev) => prev + 1);
            toast.success('Reposted to your feed.');
            onShare?.(postId, res.data);
        } catch (err) {
            toast.error(extractApiError(err, 'Failed to repost.'));
        } finally {
            setIsSharing(false);
        }
    };

    const handleQuoteSubmit = async (e) => {
        e.preventDefault();
        if (!postId || isSharing) return;
        setIsSharing(true);
        try {
            const res = await axios.post(`/posts/${postId}/share`, {
                caption: quoteCaption.trim() || undefined,
            });
            setShareCount((prev) => prev + 1);
            setQuoteCaption('');
            setShowQuoteModal(false);
            toast.success('Quote post shared.');
            onShare?.(postId, res.data);
        } catch (err) {
            toast.error(extractApiError(err, 'Failed to share quote post.'));
        } finally {
            setIsSharing(false);
        }
    };

    const handleCopyLink = async () => {
        setShowShareMenu(false);
        setShowOptionsMenu(false);
        try {
            await copyTextToClipboard(getPostUrl());
            toast.success('Link copied to clipboard.');
        } catch {
            toast.error('Unable to copy link.');
        }
    };

    const handleDoubleTap = () => {
        if (!isLiked) {
            handleLike();
        }
        setShowHeartPop(true);
        setTimeout(() => setShowHeartPop(false), 750);
    };

    const confirmDelete = async () => {
        if (!postId || isDeleting) return;
        setIsDeleting(true);
        try {
            await axios.delete(`/posts/${postId}`);
            setShowDeleteModal(false);
            toast.success('Post deleted.');
            onDelete?.(postId);
        } catch (err) {
            toast.error(extractApiError(err, 'Failed to delete post.'));
        } finally {
            setIsDeleting(false);
        }
    };

    const createdAtIso =
        post.created_at && !Number.isNaN(new Date(post.created_at).getTime())
            ? new Date(post.created_at).toISOString()
            : undefined;

    return (
        <article className="relative w-full max-w-xl mx-auto rounded-3xl border border-border-default bg-bg-surface p-4 sm:p-5 shadow-sm transition-shadow hover:shadow-md mb-6 sm:mb-8">
            <div className="flex flex-col gap-4">
                {/* Author Header */}
                <div className="flex items-center gap-3">
                    <Link
                        href={`/profile/${encodeURIComponent(authorUsername)}`}
                        aria-label={`View ${authorUsername}'s profile`}
                        className="inline-flex shrink-0 items-center justify-center rounded-full border-2 border-accent-gold/25 hover:border-brand-primary transition-colors"
                    >
                        <UserAvatar
                            src={author.avatar_url}
                            name={authorName}
                            alt={`${authorUsername} avatar`}
                            size={44}
                        />
                    </Link>

                    <div className="flex-1 min-w-0">
                        <Link
                            href={`/profile/${encodeURIComponent(authorUsername)}`}
                            className="block font-display text-base sm:text-lg font-bold tracking-tight text-text-primary hover:text-text-accent transition-colors truncate"
                        >
                            {authorName}
                        </Link>
                        <p className="font-body text-xs text-text-secondary flex flex-wrap items-center gap-x-1.5">
                            <Link
                                href={`/profile/${encodeURIComponent(authorUsername)}`}
                                className="hover:underline truncate"
                            >
                                @{authorUsername}
                            </Link>
                            <span aria-hidden="true">•</span>
                            <time dateTime={createdAtIso} className="text-text-tertiary">
                                {safeFormatDistanceToNow(post.created_at)}
                            </time>
                        </p>
                    </div>

                    {isOwner ? (
                        <button
                            type="button"
                            onClick={() => setShowDeleteModal(true)}
                            aria-label="Delete post"
                            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full text-text-tertiary hover:bg-bg-muted hover:text-red-700 dark:hover:text-red-400 transition-colors"
                        >
                            <Trash2 className="size-5" aria-hidden="true" />
                        </button>
                    ) : (
                        <div className="relative" ref={optionsMenuRef}>
                            <button
                                type="button"
                                onClick={() => setShowOptionsMenu((prev) => !prev)}
                                aria-label="Post options"
                                aria-expanded={showOptionsMenu}
                                aria-haspopup="menu"
                                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full text-text-tertiary hover:bg-bg-muted hover:text-text-primary transition-colors"
                            >
                                <MoreHorizontal className="size-5" aria-hidden="true" />
                            </button>
                            {showOptionsMenu && (
                                <div
                                    role="menu"
                                    className="absolute right-0 top-full mt-1 w-44 rounded-2xl border border-border-default bg-bg-surface py-1.5 shadow-xl z-30"
                                >
                                    <Link
                                        href={`/profile/${encodeURIComponent(authorUsername)}`}
                                        role="menuitem"
                                        onClick={() => setShowOptionsMenu(false)}
                                        className="flex min-h-[44px] items-center gap-2.5 px-4 text-sm font-medium text-text-primary hover:bg-bg-muted transition-colors"
                                    >
                                        <User className="size-4 text-text-secondary" aria-hidden="true" />
                                        View profile
                                    </Link>
                                    <button
                                        type="button"
                                        role="menuitem"
                                        onClick={handleCopyLink}
                                        className="flex w-full min-h-[44px] items-center gap-2.5 px-4 text-sm font-medium text-text-primary hover:bg-bg-muted transition-colors"
                                    >
                                        <Link2 className="size-4 text-text-secondary" aria-hidden="true" />
                                        Copy link
                                    </button>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* Caption */}
                {content && (
                    <div className="space-y-1.5">
                        <p className="font-body text-base leading-relaxed text-text-primary whitespace-pre-wrap break-words">
                            {renderCaptionParts(visibleContent)}
                        </p>
                        {isLongCaption && (
                            <button
                                type="button"
                                onClick={() => setIsExpanded((prev) => !prev)}
                                aria-expanded={isExpanded}
                                className="inline-flex min-h-[44px] items-center text-xs font-bold text-text-accent hover:underline"
                            >
                                {isExpanded ? 'Show less' : 'Read more'}
                            </button>
                        )}
                    </div>
                )}

                {/* Location Link */}
                {post.location?.name && (
                    <div>
                        <Link
                            href={
                                locationId
                                    ? `/explore?query=${encodeURIComponent(locationId)}&type=location&name=${encodeURIComponent(post.location.name)}`
                                    : `/explore?query=${encodeURIComponent(post.location.name)}&tab=places`
                            }
                            className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-text-accent hover:underline"
                        >
                            <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
                            <span>{post.location.name}</span>
                        </Link>
                    </div>
                )}

                {/* Repost / Original Post Preview */}
                {originalPost && (
                    <div className="rounded-2xl border border-border-default bg-bg-subtle/60 p-3 space-y-2">
                        <div className="flex items-center gap-2">
                            <UserAvatar
                                src={originalAuthor.avatar_url}
                                name={originalUsername}
                                alt={`${originalUsername} avatar`}
                                size={24}
                            />
                            <Link
                                href={`/profile/${encodeURIComponent(originalUsername)}`}
                                className="text-xs font-bold text-text-primary hover:underline truncate"
                            >
                                @{originalUsername}
                            </Link>
                            <span className="text-xs text-text-tertiary">
                                • {safeFormatDistanceToNow(originalPost.created_at)}
                            </span>
                        </div>
                        {originalPost.caption && (
                            <p className="text-sm text-text-secondary whitespace-pre-wrap break-words line-clamp-4">
                                {renderCaptionParts(originalPost.caption)}
                            </p>
                        )}
                        {Array.isArray(originalPost.media) && originalPost.media.length > 0 && (
                            <div className="overflow-hidden rounded-xl">
                                <MediaRenderer
                                    media={originalPost.media}
                                    postId={`orig-${getId(originalPost)}`}
                                    onClick={() => onMediaClick?.(originalPost)}
                                />
                            </div>
                        )}
                    </div>
                )}

                {/* Post Media */}
                {Array.isArray(post.media) && post.media.length > 0 && (
                    <div className="relative rounded-2xl overflow-hidden border border-border-default/50">
                        <MediaRenderer
                            media={post.media}
                            postId={postId}
                            onDoubleTap={handleDoubleTap}
                            onClick={() => onMediaClick?.(post)}
                        />
                        <AnimatePresence>
                            {showHeartPop && (
                                <motion.div
                                    initial={{ scale: 0, opacity: 0 }}
                                    animate={{ scale: 1, opacity: 1 }}
                                    exit={{ scale: 1.4, opacity: 0 }}
                                    className="absolute inset-0 flex items-center justify-center pointer-events-none z-30"
                                >
                                    <Heart className="text-white fill-brand-primary size-24 drop-shadow-2xl" aria-hidden="true" />
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                )}

                {/* Actions Bar */}
                <div className="flex items-center justify-between pt-2 border-t border-border-default">
                    <div className="flex items-center gap-1 sm:gap-3">
                        <button
                            type="button"
                            onClick={handleLike}
                            aria-label={isLiked ? 'Unlike post' : 'Like post'}
                            aria-pressed={isLiked}
                            className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl px-2.5 transition-colors hover:bg-bg-muted ${
                                isLiked ? 'text-brand-primary' : 'text-text-secondary hover:text-text-accent'
                            }`}
                        >
                            <Heart className={`size-5 ${isLiked ? 'fill-current' : ''}`} aria-hidden="true" />
                            <span className="text-xs font-bold tabular-nums">{likesCount}</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => onComment?.(postId)}
                            aria-label={`Comment on post (${post.comments_count || 0})`}
                            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-text-secondary hover:bg-bg-muted hover:text-text-accent transition-colors"
                        >
                            <MessageCircle className="size-5" aria-hidden="true" />
                            <span className="text-xs font-bold tabular-nums">{post.comments_count || 0}</span>
                        </button>

                        <div className="relative" ref={shareMenuRef}>
                            <button
                                type="button"
                                onClick={() => setShowShareMenu((prev) => !prev)}
                                disabled={isSharing}
                                aria-label="Share or repost"
                                aria-expanded={showShareMenu}
                                aria-haspopup="menu"
                                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-text-secondary hover:bg-bg-muted hover:text-text-accent transition-colors disabled:opacity-60"
                            >
                                {isSharing ? (
                                    <Loader2 className="size-5 animate-spin" aria-hidden="true" />
                                ) : (
                                    <Repeat className="size-5" aria-hidden="true" />
                                )}
                                <span className="text-xs font-bold tabular-nums">{shareCount}</span>
                            </button>

                            {showShareMenu && (
                                <div
                                    role="menu"
                                    className="absolute left-0 bottom-full mb-2 w-48 rounded-2xl border border-border-default bg-bg-surface py-1.5 shadow-xl z-30"
                                >
                                    <button
                                        type="button"
                                        role="menuitem"
                                        onClick={handleRepost}
                                        className="flex w-full min-h-[44px] items-center gap-2.5 px-4 text-sm font-medium text-text-primary hover:bg-bg-muted transition-colors"
                                    >
                                        <Repeat className="size-4 text-text-secondary" aria-hidden="true" />
                                        Repost
                                    </button>
                                    <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                            setShowShareMenu(false);
                                            setShowQuoteModal(true);
                                        }}
                                        className="flex w-full min-h-[44px] items-center gap-2.5 px-4 text-sm font-medium text-text-primary hover:bg-bg-muted transition-colors"
                                    >
                                        <Quote className="size-4 text-text-secondary" aria-hidden="true" />
                                        Quote post
                                    </button>
                                    <button
                                        type="button"
                                        role="menuitem"
                                        onClick={handleCopyLink}
                                        className="flex w-full min-h-[44px] items-center gap-2.5 px-4 text-sm font-medium text-text-primary hover:bg-bg-muted transition-colors"
                                    >
                                        <Link2 className="size-4 text-text-secondary" aria-hidden="true" />
                                        Copy link
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={handleBookmark}
                        aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark post'}
                        aria-pressed={isBookmarked}
                        className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl transition-colors hover:bg-bg-muted ${
                            isBookmarked ? 'text-accent-gold' : 'text-text-secondary hover:text-accent-gold'
                        }`}
                    >
                        <Bookmark className={`size-5 ${isBookmarked ? 'fill-current' : ''}`} aria-hidden="true" />
                    </button>
                </div>
            </div>

            {/* Delete Confirmation Dialog */}
            <Dialog
                open={showDeleteModal}
                onClose={() => { if (!isDeleting) setShowDeleteModal(false); }}
                title="Delete this post?"
                description="This post and its comments will be permanently removed. This action cannot be undone."
                closeOnBackdrop={!isDeleting}
                closeOnEscape={!isDeleting}
                className="max-w-sm"
            >
                <div className="flex flex-col gap-3">
                    <button
                        type="button"
                        onClick={confirmDelete}
                        disabled={isDeleting}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-brand-primary px-4 py-3 text-sm font-bold text-on-brand hover:bg-primary-hover transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                        {isDeleting ? (
                            <>
                                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                                Deleting…
                            </>
                        ) : (
                            'Delete post'
                        )}
                    </button>
                    <button
                        type="button"
                        onClick={() => setShowDeleteModal(false)}
                        disabled={isDeleting}
                        className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-border-default px-4 py-3 text-sm font-bold text-text-primary hover:bg-bg-muted transition-colors disabled:opacity-60"
                    >
                        Cancel
                    </button>
                </div>
            </Dialog>

            {/* Quote Post Dialog */}
            <Dialog
                open={showQuoteModal}
                onClose={() => { if (!isSharing) setShowQuoteModal(false); }}
                title="Quote post"
                description={`Add your thoughts to @${authorUsername}'s post.`}
                className="max-w-lg"
            >
                <form onSubmit={handleQuoteSubmit} className="space-y-4">
                    <div>
                        <label htmlFor={`quote-${postId}`} className="sr-only">
                            Add your comment
                        </label>
                        <textarea
                            id={`quote-${postId}`}
                            value={quoteCaption}
                            onChange={(e) => setQuoteCaption(e.target.value)}
                            maxLength={2200}
                            rows={4}
                            placeholder="Write something about this post…"
                            className="w-full rounded-xl border border-border-ui bg-bg-base p-3 text-sm text-text-primary placeholder:text-text-tertiary focus:border-border-accent outline-none resize-none"
                        />
                        <p className="mt-1 text-right text-xs text-text-tertiary">
                            {quoteCaption.length}/2200
                        </p>
                    </div>
                    <div className="rounded-xl border border-border-default bg-bg-subtle p-3">
                        <p className="text-xs font-bold text-text-primary">@{authorUsername}</p>
                        {content && (
                            <p className="mt-1 text-xs text-text-secondary line-clamp-3">{content}</p>
                        )}
                    </div>
                    <div className="flex justify-end gap-3">
                        <button
                            type="button"
                            onClick={() => setShowQuoteModal(false)}
                            disabled={isSharing}
                            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border-default px-5 text-sm font-bold text-text-primary hover:bg-bg-muted transition-colors disabled:opacity-60"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={isSharing}
                            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-brand-primary px-5 text-sm font-bold text-on-brand hover:bg-primary-hover transition-colors disabled:opacity-60"
                        >
                            {isSharing ? (
                                <>
                                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                                    Posting…
                                </>
                            ) : (
                                'Post quote'
                            )}
                        </button>
                    </div>
                </form>
            </Dialog>
        </article>
    );
};

export default PostCard;
