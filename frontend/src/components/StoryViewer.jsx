"use client";
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
    X,
    ChevronLeft,
    ChevronRight,
    Volume2,
    VolumeX,
    Eye,
    Trash2,
    Pause,
    Play,
    Loader2,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import axios from '../api/axios';
import { useVideo } from '../context/VideoContext';
import { useAuth } from '../context/AuthContext';
import UserAvatar from './UserAvatar';
import Dialog from './ui/Dialog';
import { useToast } from './ui/ToastProvider';
import { getId, safeFormatDistanceToNow } from '../utils/ids';
import { extractApiError } from '../utils/errors';

const REACTION_EMOJIS = ['❤️', '🔥', '😂', '😮', '👏'];
const IMAGE_DURATION_MS = 8000;
const TICK_INTERVAL_MS = 50;

const isStoryVideo = (story) => {
    if (!story) return false;
    return Boolean(
        story.media_type?.startsWith('video') ||
        story.media_url?.match(/\.(mp4|mov|webm)(\?|$)/i)
    );
};

const StoryViewer = ({
    storyGroups,
    initialGroupIndex = 0,
    onClose,
    onStoryViewed,
    onStoryDeleted,
}) => {
    const [mounted, setMounted] = useState(false);
    const [groupIndex, setGroupIndex] = useState(initialGroupIndex);
    const [storyIndex, setStoryIndex] = useState(0);
    const [progress, setProgress] = useState(0);
    const [isPaused, setIsPaused] = useState(false);
    const [isHolding, setIsHolding] = useState(false);
    const [isTabHidden, setIsTabHidden] = useState(false);
    const [floatingEmoji, setFloatingEmoji] = useState(null);
    const [showViewersSheet, setShowViewersSheet] = useState(false);
    const [viewers, setViewers] = useState([]);
    const [reactions, setReactions] = useState([]);
    const [loadingViewers, setLoadingViewers] = useState(false);
    const [viewersError, setViewersError] = useState(null);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);
    const [localDeletedIds, setLocalDeletedIds] = useState(() => new Set());
    const [dragOffsetY, setDragOffsetY] = useState(0);

    const { isMuted, toggleMute } = useVideo();
    const { user } = useAuth();
    const toast = useToast();

    const videoRef = useRef(null);
    const viewedRef = useRef(new Set());
    const advancedForStoryRef = useRef('');
    const swipeStartRef = useRef(null);
    const holdTimerRef = useRef(null);

    useEffect(() => {
        setMounted(true);
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = prevOverflow;
            if (holdTimerRef.current) {
                clearTimeout(holdTimerRef.current);
                holdTimerRef.current = null;
            }
        };
    }, []);

    // Filter deleted stories locally while viewer stays open
    const activeGroups = React.useMemo(
        () =>
            (storyGroups || [])
                .map((group) => ({
                    ...group,
                    stories: (group.stories || []).filter((s) => !localDeletedIds.has(getId(s))),
                }))
                .filter((group) => group.stories.length > 0),
        [storyGroups, localDeletedIds]
    );

    const safeGroupIndex = activeGroups.length > 0 ? Math.min(groupIndex, activeGroups.length - 1) : 0;
    const currentGroup = activeGroups[safeGroupIndex];
    const safeStoryIndex = currentGroup
        ? Math.min(storyIndex, currentGroup.stories.length - 1)
        : 0;
    const currentStory = currentGroup?.stories?.[safeStoryIndex];
    const currentStoryId = getId(currentStory);
    const isVideo = isStoryVideo(currentStory);

    const currentUserId = getId(user);
    const ownerId = String(currentStory?.owner_id || currentGroup?.user_id || '');
    const isOwner = Boolean(currentUserId && ownerId && currentUserId === ownerId);

    const effectivePaused = isPaused || isHolding || isTabHidden || showViewersSheet || showDeleteConfirm;

    useEffect(() => {
        if (!currentGroup || !currentStory) {
            onClose?.();
        }
    }, [currentGroup, currentStory, onClose]);

    const currentGroupStoryCount = currentGroup?.stories?.length || 0;
    const activeGroupsCount = activeGroups.length;

    const nextStory = useCallback(() => {
        if (!currentGroupStoryCount) return;
        if (safeStoryIndex < currentGroupStoryCount - 1) {
            setStoryIndex(safeStoryIndex + 1);
            setProgress(0);
        } else if (safeGroupIndex < activeGroupsCount - 1) {
            setGroupIndex(safeGroupIndex + 1);
            setStoryIndex(0);
            setProgress(0);
        } else {
            onClose?.();
        }
    }, [currentGroupStoryCount, safeStoryIndex, safeGroupIndex, activeGroupsCount, onClose]);

    const prevStory = useCallback(() => {
        if (safeStoryIndex > 0) {
            setStoryIndex(safeStoryIndex - 1);
            setProgress(0);
        } else if (safeGroupIndex > 0) {
            const prevGroup = activeGroups[safeGroupIndex - 1];
            setGroupIndex(safeGroupIndex - 1);
            setStoryIndex(Math.max(0, (prevGroup?.stories?.length || 1) - 1));
            setProgress(0);
        }
    }, [safeStoryIndex, safeGroupIndex, activeGroups]);

    // Record view once per story
    useEffect(() => {
        if (!currentStoryId || viewedRef.current.has(currentStoryId)) return;
        viewedRef.current.add(currentStoryId);
        onStoryViewed?.(currentStoryId);
        axios.post(`/stories/${currentStoryId}/view`).catch(() => {
            // Silently ignore view tracking errors so viewing stays uninterrupted
        });
    }, [currentStoryId, onStoryViewed]);

    // Pause on browser tab visibility change
    useEffect(() => {
        const handleVisibility = () => {
            setIsTabHidden(document.hidden);
        };
        document.addEventListener('visibilitychange', handleVisibility);
        return () => document.removeEventListener('visibilitychange', handleVisibility);
    }, []);

    // Sync video play/pause with effectivePaused
    useEffect(() => {
        if (!isVideo || !videoRef.current) return;
        if (effectivePaused) {
            videoRef.current.pause();
        } else {
            const p = videoRef.current.play();
            if (p && typeof p.catch === 'function') {
                p.catch(() => {});
            }
        }
    }, [effectivePaused, isVideo, currentStoryId]);

    // Image story timer (no side-effects inside setProgress updater)
    useEffect(() => {
        if (!currentStoryId || isVideo || effectivePaused) return undefined;
        const step = (TICK_INTERVAL_MS / IMAGE_DURATION_MS) * 100;

        const timer = setInterval(() => {
            setProgress((prev) => Math.min(100, prev + step));
        }, TICK_INTERVAL_MS);

        return () => clearInterval(timer);
    }, [currentStoryId, isVideo, effectivePaused]);

    // Advance in separate effect once progress reaches 100%
    useEffect(() => {
        if (!currentStoryId || isVideo || progress < 100) return;
        if (advancedForStoryRef.current === currentStoryId) return;
        advancedForStoryRef.current = currentStoryId;
        nextStory();
    }, [progress, isVideo, currentStoryId, nextStory]);

    // Reset advance guard when active story changes
    useEffect(() => {
        if (advancedForStoryRef.current !== currentStoryId) {
            advancedForStoryRef.current = '';
        }
    }, [currentStoryId]);

    // Keyboard navigation
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (showViewersSheet || showDeleteConfirm) return;
            if (e.target?.tagName === 'INPUT' || e.target?.tagName === 'TEXTAREA') return;

            if (e.key === 'Escape') {
                e.preventDefault();
                onClose?.();
            } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                nextStory();
            } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                prevStory();
            } else if (e.key === ' ' || e.code === 'Space') {
                e.preventDefault();
                setIsPaused((prev) => !prev);
            } else if ((e.key === 'm' || e.key === 'M') && isVideo) {
                e.preventDefault();
                toggleMute();
            }
        };

        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [nextStory, prevStory, onClose, toggleMute, isVideo, showViewersSheet, showDeleteConfirm]);

    // Fetch owner viewers & reactions when sheet opens
    const openViewersSheet = async () => {
        if (!isOwner || !currentStoryId) return;
        setShowViewersSheet(true);
        setLoadingViewers(true);
        setViewersError(null);
        try {
            const [viewersRes, reactionsRes] = await Promise.all([
                axios.get(`/stories/${currentStoryId}/viewers`),
                axios.get(`/stories/${currentStoryId}/reactions`),
            ]);
            setViewers(Array.isArray(viewersRes.data) ? viewersRes.data : []);
            setReactions(Array.isArray(reactionsRes.data) ? reactionsRes.data : []);
        } catch (err) {
            setViewersError(extractApiError(err, 'Unable to load story viewers.'));
        } finally {
            setLoadingViewers(false);
        }
    };

    const handleReact = async (emoji) => {
        if (!currentStoryId) return;
        setFloatingEmoji(emoji);
        setTimeout(() => setFloatingEmoji(null), 900);
        try {
            await axios.post(`/stories/${currentStoryId}/react?emoji=${encodeURIComponent(emoji)}`);
        } catch (err) {
            toast.error(extractApiError(err, 'Failed to send reaction.'));
        }
    };

    const handleDeleteStory = async () => {
        if (!currentStoryId || isDeleting) return;
        setIsDeleting(true);
        try {
            await axios.delete(`/stories/${currentStoryId}`);
            setShowDeleteConfirm(false);
            setLocalDeletedIds((prev) => {
                const next = new Set(prev);
                next.add(currentStoryId);
                return next;
            });
            setProgress(0);
            toast.success('Story deleted.');
            onStoryDeleted?.(currentStoryId);
        } catch (err) {
            toast.error(extractApiError(err, 'Failed to delete story.'));
        } finally {
            setIsDeleting(false);
        }
    };

    const handlePointerDownStage = () => {
        if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
        holdTimerRef.current = setTimeout(() => {
            setIsHolding(true);
        }, 160);
    };

    const handlePointerUpStage = () => {
        if (holdTimerRef.current) {
            clearTimeout(holdTimerRef.current);
            holdTimerRef.current = null;
        }
        if (isHolding) {
            setIsHolding(false);
        }
    };

    const handleTouchStartCard = (e) => {
        if (e.touches.length !== 1) return;
        swipeStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    };

    const handleTouchMoveCard = (e) => {
        if (!swipeStartRef.current || e.touches.length !== 1) return;
        const dy = e.touches[0].clientY - swipeStartRef.current.y;
        const dx = e.touches[0].clientX - swipeStartRef.current.x;
        if (dy > 0 && dy > Math.abs(dx)) {
            setDragOffsetY(dy);
        }
    };

    const handleTouchEndCard = () => {
        if (dragOffsetY > 85) {
            onClose?.();
        }
        setDragOffsetY(0);
        swipeStartRef.current = null;
    };

    if (!mounted || !currentGroup || !currentStory) return null;

    const mediaUrl = currentStory.media_url || '';
    const createdAtIso =
        currentStory.created_at && !Number.isNaN(new Date(currentStory.created_at).getTime())
            ? new Date(currentStory.created_at).toISOString()
            : undefined;

    return createPortal(
        <div
            role="dialog"
            aria-modal="true"
            aria-label={`${currentGroup.username}'s story`}
            className="fixed inset-0 z-[100] bg-black/95 flex items-center justify-center p-0 sm:p-4"
            onClick={(e) => {
                if (e.target === e.currentTarget) onClose?.();
            }}
        >
            {/* Desktop Previous Group Arrow */}
            {safeGroupIndex > 0 && (
                <button
                    type="button"
                    aria-label="Previous user's story"
                    onClick={(e) => {
                        e.stopPropagation();
                        setGroupIndex(safeGroupIndex - 1);
                        setStoryIndex(0);
                        setProgress(0);
                    }}
                    className="hidden md:inline-flex absolute left-6 top-1/2 -translate-y-1/2 min-h-[48px] min-w-[48px] items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors z-30"
                >
                    <ChevronLeft className="size-8" aria-hidden="true" />
                </button>
            )}

            <div
                onTouchStart={handleTouchStartCard}
                onTouchMove={handleTouchMoveCard}
                onTouchEnd={handleTouchEndCard}
                style={{
                    transform: dragOffsetY > 0 ? `translateY(${dragOffsetY}px)` : undefined,
                    opacity: dragOffsetY > 0 ? Math.max(0.4, 1 - dragOffsetY / 300) : 1,
                }}
                className="relative w-full max-w-[450px] h-[100dvh] sm:h-[90vh] bg-black sm:rounded-[2rem] border-0 sm:border sm:border-white/15 overflow-hidden shadow-2xl flex items-center justify-center transition-[opacity,transform] duration-150"
            >
                {/* Blurred Ambient Background */}
                {mediaUrl && (
                    <div className="absolute inset-0 z-0 pointer-events-none">
                        {isVideo ? (
                            <video
                                src={mediaUrl}
                                className="w-full h-full object-cover blur-2xl opacity-35 scale-110"
                                muted
                                playsInline
                                preload="metadata"
                            />
                        ) : (
                            <img
                                src={mediaUrl}
                                alt=""
                                className="w-full h-full object-cover blur-2xl opacity-35 scale-110"
                            />
                        )}
                    </div>
                )}

                {/* Main Media */}
                <AnimatePresence mode="wait">
                    <motion.div
                        key={currentStoryId || `${safeGroupIndex}-${safeStoryIndex}`}
                        initial={{ opacity: 0.4 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0.4 }}
                        transition={{ duration: 0.18 }}
                        className="relative z-10 w-full h-full flex items-center justify-center"
                    >
                        {isVideo ? (
                            <video
                                ref={videoRef}
                                src={mediaUrl}
                                className="w-full h-full object-contain"
                                autoPlay
                                muted={Boolean(isMuted)}
                                playsInline
                                onTimeUpdate={(e) => {
                                    if (e.currentTarget.duration > 0) {
                                        setProgress(
                                            Math.min(100, (e.currentTarget.currentTime / e.currentTarget.duration) * 100)
                                        );
                                    }
                                }}
                                onEnded={nextStory}
                            />
                        ) : (
                            <img
                                src={mediaUrl}
                                alt={currentStory.caption || `${currentGroup.username}'s story`}
                                className="w-full h-full object-contain select-none"
                            />
                        )}
                    </motion.div>
                </AnimatePresence>

                {/* Tap & Hold Navigation Overlays */}
                <div
                    className="absolute inset-0 z-10 flex"
                    onPointerDown={handlePointerDownStage}
                    onPointerUp={handlePointerUpStage}
                    onPointerCancel={handlePointerUpStage}
                    onPointerLeave={handlePointerUpStage}
                >
                    <button
                        type="button"
                        aria-label="Previous story"
                        onClick={() => { if (!isHolding) prevStory(); }}
                        className="w-1/3 h-full cursor-pointer bg-transparent border-0 focus-visible:outline-none"
                    />
                    <button
                        type="button"
                        aria-label="Next story"
                        onClick={() => { if (!isHolding) nextStory(); }}
                        className="w-2/3 h-full cursor-pointer bg-transparent border-0 focus-visible:outline-none"
                    />
                </div>

                {/* Floating Reaction Feedback */}
                <AnimatePresence>
                    {floatingEmoji && (
                        <motion.div
                            initial={{ opacity: 0, scale: 0.5, y: 20 }}
                            animate={{ opacity: 1, scale: 1.5, y: -40 }}
                            exit={{ opacity: 0, scale: 2, y: -100 }}
                            className="absolute inset-0 flex items-center justify-center pointer-events-none z-30 text-6xl drop-shadow-2xl"
                            aria-hidden="true"
                        >
                            {floatingEmoji}
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* Progress Bars */}
                <div className="absolute top-0 left-0 right-0 pt-[max(0.75rem,env(safe-area-inset-top))] px-3 flex gap-1.5 z-20 pointer-events-none">
                    {currentGroup.stories.map((s, idx) => (
                        <div key={getId(s) || idx} className="h-1 flex-1 bg-white/30 rounded-full overflow-hidden">
                            <div
                                className="h-full bg-white transition-[width] duration-75 ease-linear"
                                style={{
                                    width: idx === safeStoryIndex ? `${progress}%` : idx < safeStoryIndex ? '100%' : '0%',
                                }}
                            />
                        </div>
                    ))}
                </div>

                {/* Top Header */}
                <div className="absolute top-0 left-0 right-0 pt-[calc(max(0.75rem,env(safe-area-inset-top))+1rem)] px-3 pb-6 bg-gradient-to-b from-black/70 to-transparent flex items-center justify-between gap-2 z-20">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <UserAvatar
                            src={currentGroup.avatar_url}
                            name={currentGroup.username}
                            alt={`${currentGroup.username} avatar`}
                            size={38}
                        />
                        <div className="min-w-0">
                            <span className="block text-white font-bold drop-shadow text-sm truncate">
                                {currentGroup.username}
                            </span>
                            <time dateTime={createdAtIso} className="block text-white/80 text-xs drop-shadow">
                                {safeFormatDistanceToNow(currentStory.created_at)}
                            </time>
                        </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                setIsPaused((prev) => !prev);
                            }}
                            aria-label={isPaused ? 'Resume story' : 'Pause story'}
                            aria-pressed={isPaused}
                            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-white hover:bg-white/15 transition-colors"
                        >
                            {isPaused ? <Play className="size-5 fill-current" aria-hidden="true" /> : <Pause className="size-5" aria-hidden="true" />}
                        </button>

                        {isVideo && (
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    toggleMute();
                                }}
                                aria-label={isMuted ? 'Unmute story video' : 'Mute story video'}
                                aria-pressed={!isMuted}
                                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-white hover:bg-white/15 transition-colors"
                            >
                                {isMuted ? <VolumeX className="size-5" aria-hidden="true" /> : <Volume2 className="size-5" aria-hidden="true" />}
                            </button>
                        )}

                        {isOwner && (
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setShowDeleteConfirm(true);
                                }}
                                aria-label="Delete story"
                                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-white hover:bg-white/15 transition-colors"
                            >
                                <Trash2 className="size-5" aria-hidden="true" />
                            </button>
                        )}

                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                onClose?.();
                            }}
                            aria-label="Close story viewer"
                            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-white hover:bg-white/15 transition-colors"
                        >
                            <X className="size-6" aria-hidden="true" />
                        </button>
                    </div>
                </div>

                {/* Footer: Caption + Owner Viewers OR Viewer Emoji Reactions */}
                <div className="absolute bottom-0 left-0 right-0 px-4 pt-16 pb-[max(1.25rem,env(safe-area-inset-bottom))] z-20 bg-gradient-to-t from-black/85 via-black/45 to-transparent space-y-3">
                    {currentStory.caption && (
                        <p className="text-white text-base font-medium drop-shadow text-center break-words">
                            {currentStory.caption}
                        </p>
                    )}

                    {isOwner ? (
                        <div className="flex justify-center">
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    openViewersSheet();
                                }}
                                className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md px-5 text-xs font-bold text-white transition-colors"
                            >
                                <Eye className="size-4" aria-hidden="true" />
                                <span>
                                    {currentStory.views_count ?? 0}{' '}
                                    {(currentStory.views_count ?? 0) === 1 ? 'view' : 'views'}
                                </span>
                            </button>
                        </div>
                    ) : (
                        <div
                            className="flex items-center justify-center gap-1.5"
                            role="group"
                            aria-label="React to story"
                        >
                            {REACTION_EMOJIS.map((emoji) => (
                                <button
                                    key={emoji}
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        handleReact(emoji);
                                    }}
                                    aria-label={`React with ${emoji}`}
                                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-white/15 hover:bg-white/30 active:scale-90 backdrop-blur-md text-xl transition-all"
                                >
                                    {emoji}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* Desktop Next Group Arrow */}
            {safeGroupIndex < activeGroups.length - 1 && (
                <button
                    type="button"
                    aria-label="Next user's story"
                    onClick={(e) => {
                        e.stopPropagation();
                        setGroupIndex(safeGroupIndex + 1);
                        setStoryIndex(0);
                        setProgress(0);
                    }}
                    className="hidden md:inline-flex absolute right-6 top-1/2 -translate-y-1/2 min-h-[48px] min-w-[48px] items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors z-30"
                >
                    <ChevronRight className="size-8" aria-hidden="true" />
                </button>
            )}

            {/* Owner Viewers & Reactions Dialog */}
            <Dialog
                open={showViewersSheet}
                onClose={() => setShowViewersSheet(false)}
                title="Story viewers"
                description={`${viewers.length} ${viewers.length === 1 ? 'viewer' : 'viewers'} · ${reactions.length} ${reactions.length === 1 ? 'reaction' : 'reactions'}`}
                className="max-w-md"
            >
                {loadingViewers ? (
                    <div className="flex items-center justify-center py-8">
                        <Loader2 className="size-6 animate-spin text-brand-primary" aria-hidden="true" />
                    </div>
                ) : viewersError ? (
                    <p className="text-sm text-text-secondary py-4 text-center">{viewersError}</p>
                ) : viewers.length === 0 && reactions.length === 0 ? (
                    <p className="text-sm text-text-secondary py-6 text-center">
                        No views yet. Check back soon!
                    </p>
                ) : (
                    <div className="space-y-5 max-h-[55vh] overflow-y-auto custom-scrollbar">
                        {reactions.length > 0 && (
                            <div className="space-y-2">
                                <h3 className="text-xs font-bold uppercase tracking-wider text-text-tertiary">
                                    Reactions
                                </h3>
                                <div className="space-y-2">
                                    {reactions.map((r, idx) => (
                                        <div key={`${r.user_id}-${idx}`} className="flex items-center gap-3 py-1">
                                            <UserAvatar src={r.avatar_url} name={r.username} alt={r.username} size={36} />
                                            <div className="flex-1 min-w-0">
                                                <p className="text-sm font-bold text-text-primary truncate">@{r.username}</p>
                                                <p className="text-xs text-text-tertiary">{safeFormatDistanceToNow(r.created_at)}</p>
                                            </div>
                                            <span className="text-xl" aria-label={`Reacted ${r.emoji}`}>{r.emoji}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {viewers.length > 0 && (
                            <div className="space-y-2">
                                <h3 className="text-xs font-bold uppercase tracking-wider text-text-tertiary">
                                    Viewed by
                                </h3>
                                <div className="space-y-2">
                                    {viewers.map((v, idx) => (
                                        <div key={`${v.user_id}-${idx}`} className="flex items-center gap-3 py-1">
                                            <UserAvatar src={v.avatar_url} name={v.username} alt={v.username} size={36} />
                                            <div className="flex-1 min-w-0">
                                                <p className="text-sm font-bold text-text-primary truncate">@{v.username}</p>
                                                <p className="text-xs text-text-tertiary">{safeFormatDistanceToNow(v.viewed_at)}</p>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </Dialog>

            {/* Owner Delete Confirmation Dialog */}
            <Dialog
                open={showDeleteConfirm}
                onClose={() => { if (!isDeleting) setShowDeleteConfirm(false); }}
                title="Delete this story?"
                description="This story will be removed permanently."
                closeOnBackdrop={!isDeleting}
                closeOnEscape={!isDeleting}
                className="max-w-sm"
            >
                <div className="flex flex-col gap-3">
                    <button
                        type="button"
                        onClick={handleDeleteStory}
                        disabled={isDeleting}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-brand-primary px-4 py-3 text-sm font-bold text-on-brand hover:bg-primary-hover transition-colors disabled:opacity-60"
                    >
                        {isDeleting ? (
                            <>
                                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                                Deleting…
                            </>
                        ) : (
                            'Delete story'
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
        </div>,
        document.body
    );
};

export default StoryViewer;
