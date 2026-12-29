"use client";
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import {
    Heart,
    MessageSquare,
    Music2,
    Loader2,
    Volume2,
    VolumeX,
    ChevronLeft,
    Play,
    Pause,
    RefreshCw,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import axios from '../api/axios';
import { useVideo } from '../context/VideoContext';
import { useAuth } from '../context/AuthContext';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import PostDetailModal from '../components/PostDetailModal';
import VideoPlayer from '../components/VideoPlayer';
import UserAvatar from '../components/UserAvatar';
import { useToast } from '../components/ui/ToastProvider';
import { getId } from '../utils/ids';
import { extractApiError } from '../utils/errors';

const PAGE_LIMIT = 15;
const DOUBLE_TAP_DELAY_MS = 260;

const compactCount = (value) =>
    new Intl.NumberFormat('en', {
        notation: 'compact',
        maximumFractionDigits: 1,
    }).format(Number(value) || 0);

const formatTime = (seconds) => {
    const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return `${mins}:${String(secs).padStart(2, '0')}`;
};

const ShortCard = React.memo(({ post, mediaItem, isActive, forcePause, onComment, onLikeSync }) => {
    const videoRef = useRef(null);
    const singleTapTimerRef = useRef(null);
    const lastTapRef = useRef(0);

    const { isMuted, setIsMuted, toggleMute, playVideo } = useVideo();
    const { user } = useAuth();
    const toast = useToast();

    const postId = getId(post);
    const [liked, setLiked] = useState(Boolean(post.is_liked));
    const [likesCount, setLikesCount] = useState(post.likes_count || 0);
    const [isFollowing, setIsFollowing] = useState(Boolean(post.author?.is_following));
    const [isRequested, setIsRequested] = useState(Boolean(post.author?.is_requested));
    const [followPending, setFollowPending] = useState(false);
    const [isPlaying, setIsPlaying] = useState(false);
    const [userPaused, setUserPaused] = useState(false);
    const [showHeart, setShowHeart] = useState(false);
    const [authorMetadata, setAuthorMetadata] = useState(null);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(0);
    const [showFeedback, setShowFeedback] = useState(false);
    const [feedbackType, setFeedbackType] = useState('play');

    const author = authorMetadata || post.author || post.user || {};
    const username = author.username || 'unknown';
    const caption = post.caption || post.content || '';
    const ownerId = String(post.owner_id || post.user_id || getId(author) || '');
    const currentUserId = getId(user);
    const isOwner = Boolean(currentUserId && ownerId && currentUserId === ownerId);

    // Sync like state from parent cache updates (e.g. PostDetailModal)
    useEffect(() => {
        setLiked(Boolean(post.is_liked));
        setLikesCount(post.likes_count || 0);
    }, [post.is_liked, post.likes_count, postId]);

    // Fetch missing author metadata on demand
    useEffect(() => {
        if (!author.username && ownerId) {
            let cancelled = false;
            axios
                .get(`/auth/users/${encodeURIComponent(ownerId)}`)
                .then((res) => {
                    if (cancelled || !res.data) return;
                    setAuthorMetadata(res.data);
                    if (res.data.is_following !== undefined) {
                        setIsFollowing(Boolean(res.data.is_following));
                    }
                    if (res.data.is_requested !== undefined) {
                        setIsRequested(Boolean(res.data.is_requested));
                    }
                })
                .catch(() => {});
            return () => {
                cancelled = true;
            };
        }
        if (author.is_following !== undefined) setIsFollowing(Boolean(author.is_following));
        if (author.is_requested !== undefined) setIsRequested(Boolean(author.is_requested));
        return undefined;
    }, [ownerId, author.username, author.is_following, author.is_requested]);

    // Clean up single-tap debounce timer on unmount
    useEffect(() => {
        return () => {
            if (singleTapTimerRef.current) {
                clearTimeout(singleTapTimerRef.current);
            }
        };
    }, []);

    // Manage playback when active slide or modal pause state changes
    useEffect(() => {
        const video = videoRef.current;
        if (!video) return;

        if (isActive && !forcePause && !userPaused) {
            playVideo(postId);
            const playPromise = video.play();
            if (playPromise !== undefined) {
                playPromise
                    .then(() => {
                        setIsPlaying(true);
                    })
                    .catch((error) => {
                        if (error?.name === 'NotAllowedError' && videoRef.current) {
                            videoRef.current.muted = true;
                            setIsMuted(true);
                            videoRef.current
                                .play()
                                .then(() => setIsPlaying(true))
                                .catch(() => setIsPlaying(false));
                        } else {
                            setIsPlaying(false);
                        }
                    });
            }
        } else {
            video.pause();
            setIsPlaying(false);
        }
    }, [isActive, forcePause, userPaused, postId, playVideo, setIsMuted]);

    // Reset manual pause when leaving slide
    useEffect(() => {
        if (!isActive) {
            setUserPaused(false);
            if (videoRef.current) {
                videoRef.current.currentTime = 0;
            }
            setCurrentTime(0);
        }
    }, [isActive]);

    const performLike = useCallback(
        async (nextLiked) => {
            if (!postId) return;
            setLiked(nextLiked);
            setLikesCount((prev) => (nextLiked ? prev + 1 : Math.max(0, prev - 1)));
            try {
                if (nextLiked) {
                    await axios.post(`/posts/${postId}/likes`);
                } else {
                    await axios.delete(`/posts/${postId}/likes`);
                }
                onLikeSync?.(postId, nextLiked);
            } catch (err) {
                setLiked(!nextLiked);
                setLikesCount((prev) => (!nextLiked ? prev + 1 : Math.max(0, prev - 1)));
                toast.error(extractApiError(err, 'Could not update like.'));
            }
        },
        [postId, onLikeSync, toast]
    );

    const handleLikeButton = () => {
        performLike(!liked);
    };

    const handleDoubleTapLike = () => {
        if (!liked) {
            performLike(true);
        }
        setShowHeart(true);
        setTimeout(() => setShowHeart(false), 750);
    };

    const handleTap = () => {
        const now = Date.now();
        const delta = now - lastTapRef.current;

        if (delta > 0 && delta < DOUBLE_TAP_DELAY_MS) {
            // Double tap: cancel pending single tap and strictly like
            if (singleTapTimerRef.current) {
                clearTimeout(singleTapTimerRef.current);
                singleTapTimerRef.current = null;
            }
            lastTapRef.current = 0;
            handleDoubleTapLike();
            return;
        }

        lastTapRef.current = now;
        singleTapTimerRef.current = setTimeout(() => {
            singleTapTimerRef.current = null;
            const video = videoRef.current;
            if (!video) return;

            if (isPlaying) {
                video.pause();
                setIsPlaying(false);
                setUserPaused(true);
                setFeedbackType('pause');
            } else {
                setUserPaused(false);
                const p = video.play();
                if (p && typeof p.catch === 'function') p.catch(() => {});
                setIsPlaying(true);
                setFeedbackType('play');
            }
            setShowFeedback(true);
            setTimeout(() => setShowFeedback(false), 550);
        }, DOUBLE_TAP_DELAY_MS);
    };

    const handleFollowToggle = async () => {
        if (!ownerId || followPending) return;
        const shouldUnfollow = isFollowing || isRequested;
        setFollowPending(true);
        try {
            if (shouldUnfollow) {
                await axios.delete(`/users/${ownerId}/follow`);
                setIsFollowing(false);
                setIsRequested(false);
            } else {
                const res = await axios.post(`/users/${ownerId}/follow`);
                const relStatus = String(res.data?.relationship_status || '').toLowerCase();
                const requested = relStatus === 'pending';
                setIsFollowing(!requested);
                setIsRequested(requested);
            }
        } catch (err) {
            toast.error(extractApiError(err, 'Could not update follow status.'));
        } finally {
            setFollowPending(false);
        }
    };

    const handleSeek = (e) => {
        if (duration <= 0) return;
        const time = parseFloat(e.target.value);
        if (!Number.isFinite(time)) return;
        if (videoRef.current) {
            videoRef.current.currentTime = time;
            setCurrentTime(time);
        }
    };

    const onTimeUpdate = () => {
        if (videoRef.current) {
            setCurrentTime(videoRef.current.currentTime);
        }
    };

    const onLoadedMetadata = () => {
        if (videoRef.current && Number.isFinite(videoRef.current.duration) && videoRef.current.duration > 0) {
            setDuration(videoRef.current.duration);
        }
    };

    const media =
        mediaItem ||
        post.media?.find(
            (m) => m?.media_type?.startsWith('video') || m?.view_link?.includes('/video/upload/')
        );

    const hlsUrl = media?.hls_url || '';
    const optimizedUrl =
        media?.optimized_url ||
        (media?.view_link
            ? media.view_link.replace(/\.(jpg|jpeg|png|webp)$/i, '.mp4')
            : '');
    const thumbUrl =
        media?.thumbnail_url ||
        (media?.view_link ? media.view_link.replace(/\.[^/.]+$/, '.jpg') : undefined);
    const videoSrc = hlsUrl || optimizedUrl;
    const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

    return (
        <div className="relative h-full w-full bg-black snap-start flex items-center justify-center overflow-hidden">
            {/* Ambient blurred backdrop */}
            {thumbUrl && (
                <div className="absolute inset-0 z-0 pointer-events-none">
                    <img
                        src={thumbUrl}
                        alt=""
                        className="h-full w-full object-cover blur-3xl opacity-35 scale-110"
                    />
                </div>
            )}

            {videoSrc ? (
                <VideoPlayer
                    ref={videoRef}
                    src={videoSrc}
                    fallbackSrc={optimizedUrl}
                    poster={thumbUrl}
                    className="relative z-10 max-h-full max-w-full w-auto h-full object-contain cursor-pointer"
                    loop
                    playsInline
                    muted={Boolean(isMuted)}
                    autoPlay={isActive && !forcePause && !userPaused}
                    onClick={handleTap}
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    onTimeUpdate={onTimeUpdate}
                    onLoadedMetadata={onLoadedMetadata}
                    crossOrigin="anonymous"
                    aria-label={caption || `Short video by @${username}`}
                />
            ) : (
                <div className="relative z-10 flex items-center justify-center text-white/70">
                    <Loader2 className="size-8 animate-spin" aria-hidden="true" />
                </div>
            )}

            {/* Tap Animations */}
            <AnimatePresence>
                {showHeart && (
                    <motion.div
                        initial={{ opacity: 0, scale: 0.5 }}
                        animate={{ opacity: 1, scale: 1.2 }}
                        exit={{ opacity: 0, scale: 1.45 }}
                        className="absolute inset-0 flex items-center justify-center z-30 pointer-events-none"
                        aria-hidden="true"
                    >
                        <Heart className="size-28 text-white fill-brand-primary drop-shadow-2xl" />
                    </motion.div>
                )}

                {showFeedback && (
                    <motion.div
                        initial={{ opacity: 0, scale: 0.6 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 1.3 }}
                        className="absolute inset-0 flex items-center justify-center z-30 pointer-events-none"
                        aria-hidden="true"
                    >
                        <div className="p-6 bg-black/55 backdrop-blur-md rounded-full text-white border border-white/20 shadow-2xl">
                            {feedbackType === 'play' ? (
                                <Play className="size-10 fill-current" />
                            ) : (
                                <Pause className="size-10 fill-current" />
                            )}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Bottom Gradient Scrim for Contrast */}
            <div
                className="absolute inset-x-0 bottom-0 h-72 z-10 bg-gradient-to-t from-black/85 via-black/40 to-transparent pointer-events-none"
                aria-hidden="true"
            />

            {/* Right Interaction Sidebar */}
            <div className="absolute right-3 sm:right-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] flex flex-col items-center gap-4 z-20">
                <button
                    type="button"
                    onClick={handleLikeButton}
                    aria-label={liked ? 'Unlike short' : 'Like short'}
                    aria-pressed={liked}
                    className="flex flex-col items-center gap-1 min-w-[44px]"
                >
                    <span
                        className={`inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-full bg-black/45 backdrop-blur-md hover:bg-black/65 transition-colors border border-white/10 ${
                            liked ? 'text-brand-mid' : 'text-white'
                        }`}
                    >
                        <Heart className={`size-6 ${liked ? 'fill-current' : ''}`} aria-hidden="true" />
                    </span>
                    <span className="text-white text-xs font-bold drop-shadow tabular-nums">
                        {compactCount(likesCount)}
                    </span>
                </button>

                <button
                    type="button"
                    onClick={onComment}
                    aria-label={`Comments (${post.comments_count || 0})`}
                    className="flex flex-col items-center gap-1 min-w-[44px]"
                >
                    <span className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-full bg-black/45 backdrop-blur-md hover:bg-black/65 transition-colors text-white border border-white/10">
                        <MessageSquare className="size-6" aria-hidden="true" />
                    </span>
                    <span className="text-white text-xs font-bold drop-shadow tabular-nums">
                        {compactCount(post.comments_count)}
                    </span>
                </button>

                <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={isMuted ? 'Unmute video' : 'Mute video'}
                    aria-pressed={!isMuted}
                    className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-full bg-black/45 backdrop-blur-md hover:bg-black/65 transition-colors text-white border border-white/10"
                >
                    {isMuted ? (
                        <VolumeX className="size-6" aria-hidden="true" />
                    ) : (
                        <Volume2 className="size-6" aria-hidden="true" />
                    )}
                </button>
            </div>

            {/* Author & Caption */}
            <div className="absolute left-0 right-20 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] px-4 sm:px-6 z-20 pointer-events-none">
                <div className="flex flex-wrap items-center gap-2.5 mb-2.5 pointer-events-auto w-fit max-w-full">
                    <Link
                        href={`/profile/${encodeURIComponent(username)}`}
                        className="inline-flex items-center gap-2.5 min-h-[44px] group"
                    >
                        <UserAvatar
                            src={author.avatar_url}
                            name={username}
                            alt={`${username} avatar`}
                            size={40}
                            className="border-2 border-white/80"
                        />
                        <span className="text-white font-bold text-base drop-shadow group-hover:underline truncate">
                            @{username}
                        </span>
                    </Link>

                    {!isOwner && ownerId && (
                        <button
                            type="button"
                            onClick={handleFollowToggle}
                            disabled={followPending}
                            aria-pressed={isFollowing || isRequested}
                            className={`inline-flex min-h-[44px] items-center justify-center rounded-full px-4 text-xs font-bold transition-colors disabled:opacity-60 ${
                                isFollowing || isRequested
                                    ? 'bg-white/20 text-white border border-white/40 hover:bg-white/30'
                                    : 'bg-brand-primary text-on-brand hover:bg-primary-hover shadow-lg'
                            }`}
                        >
                            {followPending ? (
                                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                            ) : isFollowing ? (
                                'Following'
                            ) : isRequested ? (
                                'Requested'
                            ) : (
                                'Follow'
                            )}
                        </button>
                    )}
                </div>

                {caption && (
                    <p className="text-white text-sm leading-snug mb-2 line-clamp-2 max-w-md drop-shadow">
                        {caption}
                    </p>
                )}

                <div className="flex items-center gap-2 text-white/90 text-xs drop-shadow">
                    <Music2 className="size-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">Original Audio · @{username}</span>
                </div>
            </div>

            {/* Scrubber (>= 44px hit area + duration > 0 guard) */}
            <div className="absolute bottom-0 left-0 right-0 z-20 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex flex-col">
                <div className="h-11 flex items-center w-full">
                    <input
                        type="range"
                        min="0"
                        max={duration > 0 ? duration : 0}
                        step="0.1"
                        value={duration > 0 ? Math.min(currentTime, duration) : 0}
                        onChange={handleSeek}
                        onClick={(e) => e.stopPropagation()}
                        disabled={duration <= 0}
                        aria-label="Seek video"
                        className="w-full h-1.5 bg-white/25 rounded-full appearance-none cursor-pointer accent-white disabled:cursor-default"
                        style={{
                            background: `linear-gradient(to right, #ffffff ${progressPct}%, rgba(255, 255, 255, 0.25) ${progressPct}%)`,
                        }}
                    />
                </div>
                <div className="flex justify-between px-0.5 -mt-2 pointer-events-none">
                    <span className="text-xs text-white/85 font-mono tabular-nums">
                        {formatTime(currentTime)}
                    </span>
                    <span className="text-xs text-white/85 font-mono tabular-nums">
                        {formatTime(duration)}
                    </span>
                </div>
            </div>
        </div>
    );
});

ShortCard.displayName = 'ShortCard';

const Shorts = () => {
    const router = useRouter();
    const queryClient = useQueryClient();
    const containerRef = useRef(null);
    const slideRefs = useRef(new Map());

    const [activeIndex, setActiveIndex] = useState(0);
    const [selectedPost, setSelectedPost] = useState(null);

    const {
        data,
        isLoading,
        isError,
        error,
        refetch,
        fetchNextPage,
        hasNextPage,
        isFetchingNextPage,
    } = useInfiniteQuery({
        queryKey: ['shorts'],
        initialPageParam: 0,
        queryFn: async ({ pageParam }) => {
            const res = await axios.get(`/discovery/shorts?limit=${PAGE_LIMIT}&offset=${pageParam}`);
            return Array.isArray(res.data) ? res.data : [];
        },
        getNextPageParam: (lastPage, allPages) => {
            if (!Array.isArray(lastPage) || lastPage.length < PAGE_LIMIT) return undefined;
            return allPages.reduce((sum, page) => sum + (Array.isArray(page) ? page.length : 0), 0);
        },
    });

    const feedItems = useMemo(() => {
        const seen = new Set();
        const exploded = [];
        for (const page of data?.pages || []) {
            for (const post of page) {
                const postId = getId(post);
                const videos =
                    post.media?.filter(
                        (m) =>
                            m?.media_type?.startsWith('video') ||
                            m?.view_link?.includes('/video/upload/') ||
                            m?.media_type === 'video'
                    ) || [];

                videos.forEach((video, idx) => {
                    const feedId = `${postId}_${video.media_id || getId(video) || idx}`;
                    if (seen.has(feedId)) return;
                    seen.add(feedId);
                    exploded.push({ _feedId: feedId, post, mediaItem: video });
                });
            }
        }
        return exploded;
    }, [data]);

    // Track active Short using IntersectionObserver
    useEffect(() => {
        const root = containerRef.current;
        if (!root || feedItems.length === 0) return undefined;

        const observer = new IntersectionObserver(
            (entries) => {
                entries.forEach((entry) => {
                    if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
                        const idx = Number(entry.target.getAttribute('data-index'));
                        if (Number.isFinite(idx)) {
                            setActiveIndex(idx);
                        }
                    }
                });
            },
            { root, threshold: 0.6 }
        );

        slideRefs.current.forEach((node) => {
            if (node) observer.observe(node);
        });

        return () => observer.disconnect();
    }, [feedItems.length]);

    // Prefetch next page when nearing the end
    useEffect(() => {
        if (
            feedItems.length > 0 &&
            activeIndex >= feedItems.length - 3 &&
            hasNextPage &&
            !isFetchingNextPage
        ) {
            fetchNextPage();
        }
    }, [activeIndex, feedItems.length, hasNextPage, isFetchingNextPage, fetchNextPage]);

    const handleBack = () => {
        if (typeof window !== 'undefined' && window.history.length > 1) {
            router.back();
        } else {
            router.push('/');
        }
    };

    const handleLikeSync = useCallback(
        (postId, nextLiked) => {
            queryClient.setQueryData(['shorts'], (old) => {
                if (!old?.pages) return old;
                return {
                    ...old,
                    pages: old.pages.map((page) =>
                        page.map((p) => {
                            if (getId(p) !== postId) return p;
                            const delta = Boolean(p.is_liked) === nextLiked ? 0 : nextLiked ? 1 : -1;
                            return {
                                ...p,
                                is_liked: nextLiked,
                                likes_count: Math.max(0, (p.likes_count || 0) + delta),
                            };
                        })
                    ),
                };
            });
            setSelectedPost((prev) => {
                if (!prev || getId(prev) !== postId) return prev;
                const delta = Boolean(prev.is_liked) === nextLiked ? 0 : nextLiked ? 1 : -1;
                return {
                    ...prev,
                    is_liked: nextLiked,
                    likes_count: Math.max(0, (prev.likes_count || 0) + delta),
                };
            });
        },
        [queryClient]
    );

    const handleDeleteSync = useCallback(
        (postId) => {
            queryClient.setQueryData(['shorts'], (old) => {
                if (!old?.pages) return old;
                return {
                    ...old,
                    pages: old.pages.map((page) => page.filter((p) => getId(p) !== postId)),
                };
            });
            setSelectedPost((prev) => (prev && getId(prev) === postId ? null : prev));
        },
        [queryClient]
    );

    if (isLoading) {
        return (
            <div className="fixed inset-0 lg:left-[88px] z-[60] flex flex-col items-center justify-center bg-bg-base">
                <Loader2 className="size-10 text-brand-primary animate-spin" aria-hidden="true" />
                <p className="text-text-secondary mt-4 text-sm font-semibold">Loading shorts…</p>
            </div>
        );
    }

    if (isError && feedItems.length === 0) {
        return (
            <div className="fixed inset-0 lg:left-[88px] z-[60] flex flex-col items-center justify-center bg-bg-base p-6 text-center space-y-4">
                <h1 className="font-display text-2xl font-bold text-text-primary">
                    Could not load shorts
                </h1>
                <p className="text-sm text-text-secondary max-w-sm">
                    {extractApiError(error, 'Please check your connection and try again.')}
                </p>
                <div className="flex flex-wrap gap-3 justify-center">
                    <button
                        type="button"
                        onClick={handleBack}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border-default px-5 text-sm font-bold text-text-primary hover:bg-bg-muted transition-colors"
                    >
                        Go back
                    </button>
                    <button
                        type="button"
                        onClick={() => refetch()}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-brand-primary px-5 text-sm font-bold text-on-brand hover:bg-primary-hover transition-colors"
                    >
                        <RefreshCw className="size-4" aria-hidden="true" />
                        Retry
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="fixed inset-0 lg:left-[88px] bg-black z-[60] overflow-hidden">
            {/* Safe Back Button */}
            <button
                type="button"
                onClick={handleBack}
                aria-label="Go back"
                className="absolute top-[max(1rem,env(safe-area-inset-top))] left-4 z-40 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-black/55 backdrop-blur-md text-white hover:bg-black/75 transition-colors border border-white/15"
            >
                <ChevronLeft className="size-6" aria-hidden="true" />
            </button>

            <div
                ref={containerRef}
                className="h-full w-full overflow-y-scroll snap-y snap-mandatory hide-scrollbar scroll-smooth"
            >
                {feedItems.length > 0 ? (
                    <>
                        {feedItems.map((item, idx) => (
                            <div
                                key={item._feedId}
                                data-index={idx}
                                ref={(node) => {
                                    if (node) slideRefs.current.set(item._feedId, node);
                                    else slideRefs.current.delete(item._feedId);
                                }}
                                className="h-full w-full snap-start"
                            >
                                <ShortCard
                                    post={item.post}
                                    mediaItem={item.mediaItem}
                                    isActive={idx === activeIndex}
                                    forcePause={Boolean(selectedPost)}
                                    onComment={() => setSelectedPost(item.post)}
                                    onLikeSync={handleLikeSync}
                                />
                            </div>
                        ))}
                        {isFetchingNextPage && (
                            <div className="h-24 flex items-center justify-center bg-black text-white">
                                <Loader2 className="size-6 animate-spin" aria-hidden="true" />
                            </div>
                        )}
                    </>
                ) : (
                    <div className="h-full flex flex-col items-center justify-center text-white p-6 text-center space-y-4">
                        <p className="font-display text-xl font-bold">No shorts yet</p>
                        <p className="text-sm text-white/75 max-w-sm">
                            Upload a video post to start the feed!
                        </p>
                        <div className="flex flex-wrap gap-3 justify-center">
                            <Link
                                href="/explore"
                                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-white/30 px-5 text-sm font-bold text-white hover:bg-white/10 transition-colors"
                            >
                                Explore
                            </Link>
                            <Link
                                href="/create/post"
                                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-brand-primary px-5 text-sm font-bold text-on-brand hover:bg-primary-hover transition-colors"
                            >
                                Create Post
                            </Link>
                        </div>
                    </div>
                )}
            </div>

            {selectedPost && (
                <PostDetailModal
                    post={selectedPost}
                    onClose={() => setSelectedPost(null)}
                    onLike={handleLikeSync}
                    onDelete={handleDeleteSync}
                />
            )}
        </div>
    );
};

export default Shorts;
