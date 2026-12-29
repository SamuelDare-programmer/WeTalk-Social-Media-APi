"use client";
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Plus, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import axios from '../api/axios';
import { useRouter } from 'next/navigation';
import { useAuth } from '../context/AuthContext';
import UserAvatar from './UserAvatar';
import Skeleton from './Skeleton';
import { getId } from '../utils/ids';
import { extractApiError } from '../utils/errors';

const isStoryPlayable = (story) => {
    if (!story) return false;
    if (story.status && String(story.status).toLowerCase() === 'processing') return false;
    const url = story.media_url || story.thumbnail_url || story.media?.view_link || story.media?.url;
    return Boolean(url && typeof url === 'string' && url.trim().length > 0);
};

const StoryTray = ({
    onStoryClick,
    refreshKey = 0,
    viewedStoryIds,
    deletedStoryIds,
}) => {
    const [storyGroups, setStoryGroups] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [canScrollLeft, setCanScrollLeft] = useState(false);
    const [canScrollRight, setCanScrollRight] = useState(false);

    const scrollRef = useRef(null);
    const router = useRouter();
    const { user } = useAuth();

    const fetchStories = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await axios.get('/stories/feed');
            const rawGroups = Array.isArray(res.data) ? res.data : [];
            const sanitized = rawGroups
                .map((group) => ({
                    ...group,
                    stories: (Array.isArray(group.stories) ? group.stories : []).filter(isStoryPlayable),
                }))
                .filter((group) => group.stories.length > 0);
            setStoryGroups(sanitized);
        } catch (err) {
            setError(extractApiError(err, 'Unable to load stories.'));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchStories();
    }, [fetchStories, refreshKey]);

    const updateScrollArrows = useCallback(() => {
        const el = scrollRef.current;
        if (!el) return;
        setCanScrollLeft(el.scrollLeft > 4);
        setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    }, []);

    useEffect(() => {
        updateScrollArrows();
        const el = scrollRef.current;
        if (!el) return undefined;
        window.addEventListener('resize', updateScrollArrows);
        return () => window.removeEventListener('resize', updateScrollArrows);
    }, [storyGroups, updateScrollArrows]);

    const scrollByAmount = (delta) => {
        scrollRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
    };

    const visibleGroups = storyGroups
        .map((group) => ({
            ...group,
            stories: group.stories
                .filter((s) => !deletedStoryIds?.has(getId(s)))
                .map((s) => (viewedStoryIds?.has(getId(s)) ? { ...s, viewed: true } : s)),
        }))
        .filter((group) => group.stories.length > 0);

    const userDisplayName =
        `${user?.first_name || ''} ${user?.last_name || ''}`.trim() || user?.username || 'You';

    return (
        <section aria-label="Stories" className="relative group/tray">
            {canScrollLeft && (
                <button
                    type="button"
                    onClick={() => scrollByAmount(-240)}
                    aria-label="Scroll stories left"
                    className="hidden md:inline-flex absolute left-2 top-1/2 -translate-y-1/2 z-20 min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-border-default bg-bg-surface/95 text-text-primary shadow-lg backdrop-blur-sm hover:bg-bg-muted transition-colors"
                >
                    <ChevronLeft className="size-5" aria-hidden="true" />
                </button>
            )}

            <div
                ref={scrollRef}
                onScroll={updateScrollArrows}
                className="flex gap-3 overflow-x-auto pb-2 hide-scrollbar snap-x scroll-smooth"
            >
                {/* Always-visible "Your Story" create card */}
                <button
                    type="button"
                    onClick={() => router.push('/create/story')}
                    aria-label="Add to your story"
                    className="relative w-[96px] h-[148px] shrink-0 rounded-2xl overflow-hidden bg-bg-surface border border-border-default snap-start flex flex-col items-center justify-center gap-2 p-2 hover:border-brand-primary transition-colors group"
                >
                    <div className="relative">
                        <UserAvatar
                            src={user?.avatar_url || user?.profile_image}
                            name={userDisplayName}
                            alt="Your avatar"
                            size={56}
                        />
                        <span
                            className="absolute -bottom-1 -right-1 inline-flex size-6 items-center justify-center rounded-full bg-brand-primary text-on-brand border-2 border-bg-surface shadow-sm"
                            aria-hidden="true"
                        >
                            <Plus className="size-3.5 stroke-[3]" />
                        </span>
                    </div>
                    <span className="text-xs font-bold text-text-primary leading-tight text-center mt-1">
                        Your Story
                    </span>
                </button>

                {loading &&
                    [1, 2, 3, 4].map((i) => (
                        <Skeleton
                            key={i}
                            variant="rect"
                            className="w-[96px] h-[148px] shrink-0 rounded-2xl"
                        />
                    ))}

                {!loading && error && (
                    <div className="flex h-[148px] min-w-[200px] flex-col items-center justify-center gap-2 rounded-2xl border border-border-default bg-bg-surface px-4 text-center">
                        <p className="text-xs text-text-secondary">{error}</p>
                        <button
                            type="button"
                            onClick={fetchStories}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-border-default px-3 text-xs font-bold text-text-primary hover:bg-bg-muted transition-colors"
                        >
                            <RefreshCw className="size-3.5" aria-hidden="true" />
                            Retry
                        </button>
                    </div>
                )}

                {!loading &&
                    !error &&
                    visibleGroups.map((storyGroup, index) => {
                        const latestStory = storyGroup.stories[storyGroup.stories.length - 1] || storyGroup.stories[0];
                        const isUnread = storyGroup.stories.some((s) => !s.viewed);
                        const isVideo = Boolean(
                            latestStory?.media_type?.startsWith('video') ||
                            latestStory?.media_url?.match(/\.(mp4|mov|webm)(\?|$)/i)
                        );
                        const previewSrc = latestStory?.thumbnail_url || latestStory?.media_url;
                        const groupKey = storyGroup.user_id || getId(storyGroup.user) || storyGroup.username || `story-${index}`;

                        return (
                            <button
                                key={groupKey}
                                type="button"
                                onClick={() => onStoryClick?.(visibleGroups, index)}
                                aria-label={`View ${storyGroup.username}'s story${isUnread ? ' (unread)' : ''}`}
                                className={`relative w-[96px] h-[148px] shrink-0 rounded-2xl overflow-hidden bg-bg-muted border-2 ${
                                    isUnread ? 'border-brand-primary' : 'border-border-default'
                                } group cursor-pointer snap-start transition-transform hover:scale-[1.03] active:scale-[0.98] shadow-sm text-left`}
                            >
                                {isVideo && !latestStory?.thumbnail_url ? (
                                    <video
                                        src={latestStory.media_url}
                                        preload="metadata"
                                        muted
                                        playsInline
                                        className="w-full h-full object-cover"
                                    />
                                ) : (
                                    <img
                                        src={previewSrc}
                                        alt=""
                                        loading="lazy"
                                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                                    />
                                )}

                                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/15 pointer-events-none" />

                                <div
                                    className={`absolute top-2 left-2 rounded-full border-2 ${
                                        isUnread ? 'border-brand-primary' : 'border-white/70'
                                    } shadow-sm`}
                                >
                                    <UserAvatar
                                        src={storyGroup.avatar_url}
                                        name={storyGroup.username}
                                        alt=""
                                        size={30}
                                    />
                                </div>

                                <div className="absolute bottom-2 left-2 right-2">
                                    <span className="block text-xs font-bold text-white truncate drop-shadow-md">
                                        {storyGroup.username}
                                    </span>
                                </div>
                            </button>
                        );
                    })}
            </div>

            {canScrollRight && (
                <button
                    type="button"
                    onClick={() => scrollByAmount(240)}
                    aria-label="Scroll stories right"
                    className="hidden md:inline-flex absolute right-2 top-1/2 -translate-y-1/2 z-20 min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-border-default bg-bg-surface/95 text-text-primary shadow-lg backdrop-blur-sm hover:bg-bg-muted transition-colors"
                >
                    <ChevronRight className="size-5" aria-hidden="true" />
                </button>
            )}
        </section>
    );
};

export default StoryTray;
