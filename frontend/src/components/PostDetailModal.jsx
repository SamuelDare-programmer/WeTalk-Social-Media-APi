"use client";
import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
    X,
    Heart,
    MessageCircle,
    Share2,
    Bookmark,
    MoreHorizontal,
    Maximize2,
    Trash2,
    Link2,
    Repeat,
    Loader2,
    RefreshCw,
    CornerDownRight,
} from 'lucide-react';
import Link from 'next/link';
import axios from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useVideo } from '../context/VideoContext';
import MediaRenderer from './MediaRenderer';
import UserAvatar from './UserAvatar';
import Dialog from './ui/Dialog';
import { useToast } from './ui/ToastProvider';
import { formatCaptionWithHashtags } from '../utils/formatters';
import { getId, safeFormatDistanceToNow } from '../utils/ids';
import { extractApiError } from '../utils/errors';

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

const renderCaptionParts = (text, onNavigate) =>
    formatCaptionWithHashtags(text).map((part) => {
        if (part.type === 'hashtag') {
            const tag = part.text.replace(/^#+/, '');
            return (
                <Link
                    key={part.key}
                    href={`/explore?query=${encodeURIComponent(`#${tag}`)}&type=tag&tab=hashtags`}
                    onClick={onNavigate}
                    className="text-text-accent font-semibold hover:underline"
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
                    onClick={onNavigate}
                    className="text-text-accent font-semibold hover:underline"
                >
                    {part.text}
                </Link>
            );
        }
        return <React.Fragment key={part.key}>{part.text}</React.Fragment>;
    });

const CommentItem = ({
    comment,
    currentUserId,
    onReply,
    onLikeToggle,
    onDelete,
    onNavigate,
    isReply = false,
}) => {
    const commentId = getId(comment);
    const author = comment.author || {};
    const username = author.username || 'unknown';
    const hasLiked = Boolean(comment.user_interaction?.has_liked ?? comment.is_liked);
    const likeCount = comment.like_count ?? 0;
    const isCommentOwner = Boolean(
        comment.user_interaction?.is_author ||
            (currentUserId && String(comment.user_id || '') === currentUserId)
    );
    const createdAtIso =
        comment.created_at && !Number.isNaN(new Date(comment.created_at).getTime())
            ? new Date(comment.created_at).toISOString()
            : undefined;

    return (
        <div className={`flex gap-3 ${isReply ? 'ml-9 mt-3' : ''}`}>
            <Link
                href={`/profile/${encodeURIComponent(username)}`}
                onClick={onNavigate}
                aria-label={`View ${username}'s profile`}
                className="shrink-0 mt-0.5"
            >
                <UserAvatar
                    src={author.avatar_url}
                    name={username}
                    alt={`${username} avatar`}
                    size={isReply ? 28 : 34}
                />
            </Link>

            <div className="flex-1 min-w-0">
                <div className="text-sm break-words">
                    <Link
                        href={`/profile/${encodeURIComponent(username)}`}
                        onClick={onNavigate}
                        className="font-bold mr-2 text-text-primary hover:underline font-display"
                    >
                        {username}
                    </Link>
                    <span className="text-text-secondary font-body whitespace-pre-wrap">
                        {comment.content}
                    </span>
                </div>

                <div className="flex flex-wrap items-center gap-1 mt-0.5 text-xs text-text-tertiary font-semibold">
                    <time dateTime={createdAtIso} className="mr-2">
                        {safeFormatDistanceToNow(comment.created_at)}
                    </time>
                    {!comment.is_deleted && (
                        <>
                            <button
                                type="button"
                                onClick={() => onLikeToggle(comment)}
                                aria-label={hasLiked ? 'Unlike comment' : 'Like comment'}
                                aria-pressed={hasLiked}
                                className={`inline-flex min-h-[44px] items-center gap-1 rounded-lg px-2 transition-colors hover:bg-bg-muted ${
                                    hasLiked ? 'text-brand-primary' : 'text-text-tertiary hover:text-text-primary'
                                }`}
                            >
                                <Heart className={`size-3.5 ${hasLiked ? 'fill-current' : ''}`} aria-hidden="true" />
                                <span>{likeCount > 0 ? likeCount : 'Like'}</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => onReply(comment)}
                                className="inline-flex min-h-[44px] items-center rounded-lg px-2 text-text-tertiary hover:bg-bg-muted hover:text-text-primary transition-colors"
                            >
                                Reply
                            </button>
                            {isCommentOwner && (
                                <button
                                    type="button"
                                    onClick={() => onDelete(commentId)}
                                    aria-label="Delete comment"
                                    className="inline-flex min-h-[44px] items-center rounded-lg px-2 text-text-tertiary hover:bg-bg-muted hover:text-red-700 dark:hover:text-red-400 transition-colors"
                                >
                                    Delete
                                </button>
                            )}
                        </>
                    )}
                </div>

                {!isReply && Array.isArray(comment.latest_replies) && comment.latest_replies.length > 0 && (
                    <div className="mt-1">
                        {comment.latest_replies.map((reply) => (
                            <CommentItem
                                key={getId(reply)}
                                comment={{ ...reply, parent_id: reply.parent_id || commentId }}
                                currentUserId={currentUserId}
                                onReply={onReply}
                                onLikeToggle={onLikeToggle}
                                onDelete={onDelete}
                                onNavigate={onNavigate}
                                isReply
                            />
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};

const PostDetailModal = ({ post, onClose, onLike, onBookmark, onShare, onDelete }) => {
    const { user } = useAuth();
    const { playVideo } = useVideo();
    const toast = useToast();

    const postId = getId(post);
    const currentUserId = getId(user);
    const author = post?.author || post?.user || {};
    const username = author.username || 'unknown';
    const caption = post?.caption || post?.content || '';
    const isOwner = Boolean(currentUserId && String(post?.owner_id || getId(author) || '') === currentUserId);

    const [comments, setComments] = useState([]);
    const [loadingComments, setLoadingComments] = useState(true);
    const [commentsError, setCommentsError] = useState(null);
    const [newComment, setNewComment] = useState('');
    const [submittingComment, setSubmittingComment] = useState(false);
    const [replyTarget, setReplyTarget] = useState(null);
    const [isLiked, setIsLiked] = useState(Boolean(post?.is_liked));
    const [likesCount, setLikesCount] = useState(post?.likes_count || 0);
    const [isBookmarked, setIsBookmarked] = useState(Boolean(post?.is_bookmarked));
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [activeIndex, setActiveIndex] = useState(0);
    const [showShareMenu, setShowShareMenu] = useState(false);
    const [showMoreMenu, setShowMoreMenu] = useState(false);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);

    const commentInputRef = useRef(null);
    const shareMenuRef = useRef(null);
    const moreMenuRef = useRef(null);

    useEffect(() => {
        setIsLiked(Boolean(post?.is_liked));
        setLikesCount(post?.likes_count || 0);
        setIsBookmarked(Boolean(post?.is_bookmarked));
        setActiveIndex(0);
        setReplyTarget(null);
    }, [postId, post?.is_liked, post?.likes_count, post?.is_bookmarked]);

    useEffect(() => {
        if (postId) {
            playVideo(postId);
        }
        return () => {
            playVideo(null);
        };
    }, [postId, playVideo]);

    const fetchComments = useCallback(async () => {
        if (!postId) return;
        setLoadingComments(true);
        setCommentsError(null);
        try {
            const res = await axios.get(`/posts/${postId}/comments`);
            setComments(Array.isArray(res.data) ? res.data : []);
        } catch (err) {
            setCommentsError(extractApiError(err, 'Unable to load comments.'));
        } finally {
            setLoadingComments(false);
        }
    }, [postId]);

    useEffect(() => {
        fetchComments();
    }, [fetchComments]);

    useEffect(() => {
        if (!showShareMenu && !showMoreMenu) return undefined;
        const handleOutside = (e) => {
            if (showShareMenu && shareMenuRef.current && !shareMenuRef.current.contains(e.target)) {
                setShowShareMenu(false);
            }
            if (showMoreMenu && moreMenuRef.current && !moreMenuRef.current.contains(e.target)) {
                setShowMoreMenu(false);
            }
        };
        document.addEventListener('mousedown', handleOutside);
        return () => document.removeEventListener('mousedown', handleOutside);
    }, [showShareMenu, showMoreMenu]);

    if (!post) return null;

    const getPostUrl = () => {
        if (typeof window === 'undefined') return '';
        return `${window.location.origin}/?post=${encodeURIComponent(postId)}`;
    };

    const handlePostComment = async (e) => {
        e.preventDefault();
        const trimmed = newComment.trim();
        if (!trimmed || submittingComment || !postId) return;

        setSubmittingComment(true);
        try {
            const payload = {
                content: trimmed,
                ...(replyTarget?.parentId ? { parent_id: replyTarget.parentId } : {}),
            };
            const res = await axios.post(`/posts/${postId}/comments`, payload);
            const addedComment = {
                ...res.data,
                author: res.data?.author || {
                    username: user?.username,
                    avatar_url: user?.avatar_url,
                },
                created_at: res.data?.created_at || new Date().toISOString(),
                user_interaction: res.data?.user_interaction || {
                    has_liked: false,
                    is_author: true,
                },
                latest_replies: res.data?.latest_replies || [],
            };

            if (replyTarget?.parentId) {
                setComments((prev) =>
                    prev.map((c) => {
                        if (getId(c) !== replyTarget.parentId) return c;
                        return {
                            ...c,
                            reply_count: (c.reply_count || 0) + 1,
                            latest_replies: [...(c.latest_replies || []), addedComment],
                        };
                    })
                );
            } else {
                setComments((prev) => [addedComment, ...prev]);
            }

            setNewComment('');
            setReplyTarget(null);
        } catch (err) {
            toast.error(extractApiError(err, 'Failed to post comment.'));
        } finally {
            setSubmittingComment(false);
        }
    };

    const handleReplyClick = (comment) => {
        const rootParentId = comment.parent_id ? String(comment.parent_id) : getId(comment);
        const replyUsername = comment.author?.username || 'user';
        setReplyTarget({ parentId: rootParentId, username: replyUsername });
        setNewComment((prev) => (prev.startsWith(`@${replyUsername} `) ? prev : `@${replyUsername} `));
        setTimeout(() => {
            commentInputRef.current?.focus();
        }, 0);
    };

    const handleCommentLikeToggle = async (targetComment) => {
        const targetId = getId(targetComment);
        if (!targetId) return;

        const currentlyLiked = Boolean(targetComment.user_interaction?.has_liked ?? targetComment.is_liked);
        const nextLiked = !currentlyLiked;

        const updateCommentTree = (list, likedState, delta) =>
            list.map((c) => {
                if (getId(c) === targetId) {
                    return {
                        ...c,
                        like_count: Math.max(0, (c.like_count || 0) + delta),
                        is_liked: likedState,
                        user_interaction: {
                            ...(c.user_interaction || {}),
                            has_liked: likedState,
                        },
                    };
                }
                if (Array.isArray(c.latest_replies) && c.latest_replies.length > 0) {
                    return {
                        ...c,
                        latest_replies: updateCommentTree(c.latest_replies, likedState, delta),
                    };
                }
                return c;
            });

        setComments((prev) => updateCommentTree(prev, nextLiked, nextLiked ? 1 : -1));
        try {
            if (nextLiked) {
                await axios.post(`/posts/comments/${targetId}/likes`);
            } else {
                await axios.delete(`/posts/comments/${targetId}/likes`);
            }
        } catch (err) {
            setComments((prev) => updateCommentTree(prev, currentlyLiked, nextLiked ? -1 : 1));
            toast.error(extractApiError(err, 'Could not update comment like.'));
        }
    };

    const handleDeleteComment = async (commentId) => {
        if (!commentId) return;
        try {
            await axios.delete(`/posts/comments/${commentId}`);
            setComments((prev) =>
                prev
                    .filter((c) => getId(c) !== commentId)
                    .map((c) => ({
                        ...c,
                        latest_replies: Array.isArray(c.latest_replies)
                            ? c.latest_replies.filter((r) => getId(r) !== commentId)
                            : [],
                    }))
            );
            toast.success('Comment deleted.');
        } catch (err) {
            toast.error(extractApiError(err, 'Failed to delete comment.'));
        }
    };

    const handleLike = async () => {
        if (!postId) return;
        const nextLiked = !isLiked;
        setIsLiked(nextLiked);
        setLikesCount((prev) => (nextLiked ? prev + 1 : Math.max(0, prev - 1)));
        try {
            if (nextLiked) {
                await axios.post(`/posts/${postId}/likes`);
            } else {
                await axios.delete(`/posts/${postId}/likes`);
            }
            onLike?.(postId, nextLiked);
        } catch (err) {
            setIsLiked(!nextLiked);
            setLikesCount((prev) => (!nextLiked ? prev + 1 : Math.max(0, prev - 1)));
            toast.error(extractApiError(err, 'Could not update like.'));
        }
    };

    const handleBookmark = async () => {
        if (!postId) return;
        const nextBookmarked = !isBookmarked;
        setIsBookmarked(nextBookmarked);
        try {
            if (nextBookmarked) {
                await axios.post(`/posts/${postId}/bookmark`);
            } else {
                await axios.delete(`/posts/${postId}/bookmark`);
            }
            onBookmark?.(postId, nextBookmarked);
        } catch (err) {
            setIsBookmarked(!nextBookmarked);
            toast.error(extractApiError(err, 'Could not update bookmark.'));
        }
    };

    const handleRepost = async () => {
        setShowShareMenu(false);
        try {
            const res = await axios.post(`/posts/${postId}/share`, {});
            toast.success('Reposted to your feed.');
            onShare?.(postId, res.data);
        } catch (err) {
            toast.error(extractApiError(err, 'Failed to repost.'));
        }
    };

    const handleCopyLink = async () => {
        setShowShareMenu(false);
        setShowMoreMenu(false);
        try {
            await copyTextToClipboard(getPostUrl());
            toast.success('Link copied to clipboard.');
        } catch {
            toast.error('Unable to copy link.');
        }
    };

    const confirmDeletePost = async () => {
        if (isDeleting) return;
        setIsDeleting(true);
        try {
            await axios.delete(`/posts/${postId}`);
            setShowDeleteConfirm(false);
            toast.success('Post deleted.');
            onDelete?.(postId);
            onClose?.();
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
        <>
            <Dialog
                open={Boolean(post)}
                onClose={onClose}
                showCloseButton={false}
                closeOnEscape={!isFullscreen && !showDeleteConfirm}
                ariaLabel={`Post by ${username}`}
                className="max-w-6xl w-full rounded-[2rem] overflow-hidden border border-border-default"
            >
                <div className="-m-6 flex flex-col md:flex-row max-h-[90vh] md:h-[85vh] overflow-hidden bg-bg-surface">
                    {/* Media Column */}
                    <div className="w-full md:w-[58%] bg-black flex items-center justify-center relative shrink-0 md:shrink min-h-[260px] max-h-[45vh] md:max-h-full">
                        {(!Array.isArray(post.media) || post.media.length === 0) ? (
                            <div className="w-full h-full min-h-[260px] flex items-center justify-center p-8 bg-gradient-to-br from-brand-primary via-brand-mid to-accent-gold text-white text-center font-bold text-xl sm:text-2xl font-display">
                                {caption}
                            </div>
                        ) : (
                            <div className="w-full h-full flex items-center justify-center relative group">
                                <MediaRenderer
                                    media={post.media}
                                    postId={postId}
                                    showImmersiveIcon={false}
                                    forcePause={isFullscreen}
                                    initialIndex={activeIndex}
                                    onIndexChange={setActiveIndex}
                                />
                                <button
                                    type="button"
                                    onClick={() => setIsFullscreen(true)}
                                    aria-label="Open media fullscreen"
                                    className="absolute bottom-3 left-3 z-20 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-black/60 backdrop-blur-md text-white opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity hover:bg-black/80 border border-white/15"
                                >
                                    <Maximize2 className="size-5" aria-hidden="true" />
                                </button>
                            </div>
                        )}
                    </div>

                    {/* Details & Comments Column */}
                    <div className="w-full md:w-[42%] flex flex-col flex-1 min-h-0 bg-bg-surface md:border-l border-border-default">
                        {/* Sticky Header with always-visible Close button */}
                        <div className="p-3 sm:p-4 border-b border-border-default flex items-center justify-between gap-2 bg-bg-surface shrink-0">
                            <Link
                                href={`/profile/${encodeURIComponent(username)}`}
                                onClick={onClose}
                                className="flex items-center gap-3 min-w-0 flex-1 group"
                            >
                                <UserAvatar
                                    src={author.avatar_url}
                                    name={username}
                                    alt={`${username} avatar`}
                                    size={40}
                                />
                                <div className="min-w-0">
                                    <h2 className="font-display font-bold text-text-primary text-sm group-hover:underline truncate">
                                        {`${author.first_name || ''} ${author.last_name || ''}`.trim() || username}
                                    </h2>
                                    <p className="text-xs text-text-secondary truncate">@{username}</p>
                                </div>
                            </Link>

                            <div className="flex items-center gap-1 shrink-0">
                                <div className="relative" ref={moreMenuRef}>
                                    <button
                                        type="button"
                                        onClick={() => setShowMoreMenu((prev) => !prev)}
                                        aria-label="Post options"
                                        aria-expanded={showMoreMenu}
                                        aria-haspopup="menu"
                                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-text-tertiary hover:bg-bg-muted hover:text-text-primary transition-colors"
                                    >
                                        <MoreHorizontal className="size-5" aria-hidden="true" />
                                    </button>
                                    {showMoreMenu && (
                                        <div
                                            role="menu"
                                            className="absolute right-0 top-full mt-1 w-44 rounded-2xl border border-border-default bg-bg-surface py-1.5 shadow-xl z-30"
                                        >
                                            <button
                                                type="button"
                                                role="menuitem"
                                                onClick={handleCopyLink}
                                                className="flex w-full min-h-[44px] items-center gap-2.5 px-4 text-sm font-medium text-text-primary hover:bg-bg-muted transition-colors"
                                            >
                                                <Link2 className="size-4 text-text-secondary" aria-hidden="true" />
                                                Copy link
                                            </button>
                                            {isOwner && (
                                                <button
                                                    type="button"
                                                    role="menuitem"
                                                    onClick={() => {
                                                        setShowMoreMenu(false);
                                                        setShowDeleteConfirm(true);
                                                    }}
                                                    className="flex w-full min-h-[44px] items-center gap-2.5 px-4 text-sm font-medium text-red-700 dark:text-red-400 hover:bg-bg-muted transition-colors"
                                                >
                                                    <Trash2 className="size-4" aria-hidden="true" />
                                                    Delete post
                                                </button>
                                            )}
                                        </div>
                                    )}
                                </div>

                                <button
                                    type="button"
                                    onClick={onClose}
                                    aria-label="Close post details"
                                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-text-secondary hover:bg-bg-muted hover:text-text-primary transition-colors"
                                >
                                    <X className="size-5" aria-hidden="true" />
                                </button>
                            </div>
                        </div>

                        {/* Comments Scroll Area */}
                        <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
                            {caption && (
                                <div className="mb-5">
                                    <p className="text-text-primary text-sm whitespace-pre-wrap break-words font-body leading-relaxed">
                                        {renderCaptionParts(caption, onClose)}
                                    </p>
                                    <time
                                        dateTime={createdAtIso}
                                        className="block text-xs text-text-tertiary mt-2"
                                    >
                                        {safeFormatDistanceToNow(post.created_at)}
                                    </time>
                                </div>
                            )}
                            <div className="h-px bg-border-default mb-4" />

                            {loadingComments ? (
                                <div className="flex flex-col items-center justify-center py-10 gap-2 text-text-tertiary">
                                    <Loader2 className="size-6 animate-spin text-brand-primary" aria-hidden="true" />
                                    <span className="text-xs font-medium">Loading comments…</span>
                                </div>
                            ) : commentsError ? (
                                <div className="flex flex-col items-center justify-center py-8 gap-3 text-center">
                                    <p className="text-sm text-text-secondary">{commentsError}</p>
                                    <button
                                        type="button"
                                        onClick={fetchComments}
                                        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-border-default px-4 text-xs font-bold text-text-primary hover:bg-bg-muted transition-colors"
                                    >
                                        <RefreshCw className="size-3.5" aria-hidden="true" />
                                        Retry
                                    </button>
                                </div>
                            ) : comments.length === 0 ? (
                                <div className="text-center py-10 text-sm text-text-tertiary">
                                    No comments yet. Be the first to share your thoughts!
                                </div>
                            ) : (
                                <div className="flex flex-col gap-5">
                                    {comments.map((comment) => (
                                        <CommentItem
                                            key={getId(comment)}
                                            comment={comment}
                                            currentUserId={currentUserId}
                                            onReply={handleReplyClick}
                                            onLikeToggle={handleCommentLikeToggle}
                                            onDelete={handleDeleteComment}
                                            onNavigate={onClose}
                                        />
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Actions & Composer */}
                        <div className="border-t border-border-default p-3 sm:p-4 bg-bg-surface shrink-0 space-y-3">
                            <div className="flex justify-between items-center">
                                <div className="flex items-center gap-1">
                                    <button
                                        type="button"
                                        onClick={handleLike}
                                        aria-label={isLiked ? 'Unlike post' : 'Like post'}
                                        aria-pressed={isLiked}
                                        className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl hover:bg-bg-muted transition-colors ${
                                            isLiked ? 'text-brand-primary' : 'text-text-primary hover:text-brand-primary'
                                        }`}
                                    >
                                        <Heart className={`size-6 ${isLiked ? 'fill-current' : ''}`} aria-hidden="true" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => commentInputRef.current?.focus()}
                                        aria-label="Focus comment input"
                                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-text-primary hover:bg-bg-muted hover:text-text-accent transition-colors"
                                    >
                                        <MessageCircle className="size-6" aria-hidden="true" />
                                    </button>
                                    <div className="relative" ref={shareMenuRef}>
                                        <button
                                            type="button"
                                            onClick={() => setShowShareMenu((prev) => !prev)}
                                            aria-label="Share post"
                                            aria-expanded={showShareMenu}
                                            aria-haspopup="menu"
                                            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-text-primary hover:bg-bg-muted hover:text-text-accent transition-colors"
                                        >
                                            <Share2 className="size-6" aria-hidden="true" />
                                        </button>
                                        {showShareMenu && (
                                            <div
                                                role="menu"
                                                className="absolute left-0 bottom-full mb-2 w-44 rounded-2xl border border-border-default bg-bg-surface py-1.5 shadow-xl z-30"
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
                                    className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl hover:bg-bg-muted transition-colors ${
                                        isBookmarked ? 'text-accent-gold' : 'text-text-primary hover:text-accent-gold'
                                    }`}
                                >
                                    <Bookmark className={`size-6 ${isBookmarked ? 'fill-current' : ''}`} aria-hidden="true" />
                                </button>
                            </div>

                            <p className="text-sm font-bold text-text-primary font-display px-2">
                                {likesCount} {likesCount === 1 ? 'like' : 'likes'}
                            </p>

                            {replyTarget && (
                                <div className="flex items-center justify-between rounded-xl bg-bg-subtle px-3 py-1.5 text-xs text-text-secondary">
                                    <span className="inline-flex items-center gap-1.5 font-medium">
                                        <CornerDownRight className="size-3.5 text-text-accent" aria-hidden="true" />
                                        Replying to <strong className="text-text-primary">@{replyTarget.username}</strong>
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setReplyTarget(null)}
                                        aria-label="Cancel reply"
                                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full hover:bg-bg-muted text-text-secondary"
                                    >
                                        <X className="size-3.5" aria-hidden="true" />
                                    </button>
                                </div>
                            )}

                            <form onSubmit={handlePostComment} className="flex gap-2 items-center">
                                <label htmlFor={`comment-input-${postId}`} className="sr-only">
                                    Add a comment
                                </label>
                                <input
                                    ref={commentInputRef}
                                    id={`comment-input-${postId}`}
                                    type="text"
                                    maxLength={2200}
                                    placeholder={replyTarget ? `Reply to @${replyTarget.username}…` : 'Add a comment…'}
                                    className="flex-1 min-h-[44px] bg-bg-subtle border border-border-default focus:border-border-accent rounded-xl px-4 py-2.5 outline-none text-sm text-text-primary placeholder:text-text-tertiary transition-colors font-body"
                                    value={newComment}
                                    onChange={(e) => setNewComment(e.target.value)}
                                />
                                <button
                                    type="submit"
                                    disabled={!newComment.trim() || submittingComment}
                                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-brand-primary px-5 text-sm font-bold text-on-brand hover:bg-primary-hover disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
                                >
                                    {submittingComment ? (
                                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                                    ) : (
                                        'Post'
                                    )}
                                </button>
                            </form>
                        </div>
                    </div>
                </div>
            </Dialog>

            {/* Fullscreen Media Dialog */}
            <Dialog
                open={isFullscreen}
                onClose={() => setIsFullscreen(false)}
                showCloseButton={false}
                ariaLabel="Fullscreen media viewer"
                overlayClassName="bg-black/95 p-0"
                className="max-w-none w-screen h-screen max-h-screen rounded-none border-none bg-black shadow-none"
            >
                <div className="-m-6 relative w-screen h-screen flex items-center justify-center p-4 sm:p-10">
                    <button
                        type="button"
                        onClick={() => setIsFullscreen(false)}
                        aria-label="Close fullscreen media"
                        className="absolute top-4 right-4 z-50 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-white/15 hover:bg-white/25 text-white backdrop-blur-md transition-colors"
                    >
                        <X className="size-6" aria-hidden="true" />
                    </button>
                    <div className="w-full h-full flex items-center justify-center">
                        <MediaRenderer
                            media={post.media}
                            postId={`${postId}-fs`}
                            showImmersiveIcon={false}
                            initialIndex={activeIndex}
                            onIndexChange={setActiveIndex}
                        />
                    </div>
                </div>
            </Dialog>

            {/* Delete Post Confirmation Dialog */}
            <Dialog
                open={showDeleteConfirm}
                onClose={() => { if (!isDeleting) setShowDeleteConfirm(false); }}
                title="Delete this post?"
                description="This post and its comments will be permanently removed. This action cannot be undone."
                closeOnBackdrop={!isDeleting}
                closeOnEscape={!isDeleting}
                className="max-w-sm"
            >
                <div className="flex flex-col gap-3">
                    <button
                        type="button"
                        onClick={confirmDeletePost}
                        disabled={isDeleting}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-brand-primary px-4 py-3 text-sm font-bold text-on-brand hover:bg-primary-hover transition-colors disabled:opacity-60"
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
                        onClick={() => setShowDeleteConfirm(false)}
                        disabled={isDeleting}
                        className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-border-default px-4 py-3 text-sm font-bold text-text-primary hover:bg-bg-muted transition-colors disabled:opacity-60"
                    >
                        Cancel
                    </button>
                </div>
            </Dialog>
        </>
    );
};

export default PostDetailModal;
