"use client";
import React, { useState, useMemo, useCallback } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, RefreshCw } from 'lucide-react';
import { motion } from 'framer-motion';
import axios from '../api/axios';
import PostCard from '../components/PostCard';
import PostDetailModal from '../components/PostDetailModal';
import StoryTray from '../components/StoryTray';
import StoryViewer from '../components/StoryViewer';
import SuggestedUsers from '../components/SuggestedUsers';
import TrendingHashtags from '../components/TrendingHashtags';
import CreateFAB from '../components/CreateFAB';
import Skeleton from '../components/Skeleton';
import UserAvatar from '../components/UserAvatar';
import { useAuth } from '../context/AuthContext';
import Link from 'next/link';
import { getId } from '../utils/ids';
import { extractApiError } from '../utils/errors';

const PAGE_LIMIT = 10;

const getGroupId = (group) => String(group?.user_id || getId(group?.user) || '');

const isStoryPlayable = (story) => {
    if (!story) return false;
    if (story.status && String(story.status).toLowerCase() === 'processing') return false;
    const url = story.media_url || story.thumbnail_url || story.media?.view_link || story.media?.url;
    return Boolean(url && typeof url === 'string' && url.trim().length > 0);
};

const isPostReady = (post) => {
    if (!post?.media || post.media.length === 0) return true;
    return post.media.every((m) => m?.url || m?.view_link);
};

const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
        opacity: 1,
        transition: {
            staggerChildren: 0.03,
            ease: [0.16, 1, 0.3, 1],
        },
    },
};

const itemVariants = {
    hidden: { opacity: 0, y: 12 },
    visible: {
        opacity: 1,
        y: 0,
        transition: {
            duration: 0.28,
            ease: [0.16, 1, 0.3, 1],
        },
    },
};

const Home = () => {
    const [activeStoryGroups, setActiveStoryGroups] = useState(null);
    const [initialStoryIndex, setInitialStoryIndex] = useState(0);
    const [viewedStoryIds, setViewedStoryIds] = useState(() => new Set());
    const [deletedStoryIds, setDeletedStoryIds] = useState(() => new Set());
    const [storyRefreshKey, setStoryRefreshKey] = useState(0);
    const [selectedPost, setSelectedPost] = useState(null);

    const { user } = useAuth();
    const queryClient = useQueryClient();

    const {
        data,
        isLoading,
        isError,
        error,
        refetch,
        fetchNextPage,
        hasNextPage,
        isFetchingNextPage,
        isFetchNextPageError,
    } = useInfiniteQuery({
        queryKey: ['feed', 'home'],
        initialPageParam: 0,
        queryFn: async ({ pageParam }) => {
            const res = await axios.get(`/posts/?limit=${PAGE_LIMIT}&offset=${pageParam}`);
            return Array.isArray(res.data) ? res.data : [];
        },
        getNextPageParam: (lastPage, allPages) => {
            if (!Array.isArray(lastPage) || lastPage.length < PAGE_LIMIT) {
                return undefined;
            }
            return allPages.reduce((sum, page) => sum + (Array.isArray(page) ? page.length : 0), 0);
        },
    });

    const posts = useMemo(() => {
        const seen = new Set();
        const result = [];
        for (const page of data?.pages || []) {
            for (const post of page) {
                const pid = getId(post);
                if (!pid || seen.has(pid) || !isPostReady(post)) continue;
                seen.add(pid);
                result.push(post);
            }
        }
        return result;
    }, [data]);

    const updatePostInCache = useCallback(
        (postId, updater) => {
            queryClient.setQueryData(['feed', 'home'], (old) => {
                if (!old?.pages) return old;
                return {
                    ...old,
                    pages: old.pages.map((page) =>
                        page.map((p) => (getId(p) === postId ? updater(p) : p))
                    ),
                };
            });
            setSelectedPost((prev) => (prev && getId(prev) === postId ? updater(prev) : prev));
        },
        [queryClient]
    );

    const handleLikeSync = useCallback(
        (postId, nextLiked) => {
            updatePostInCache(postId, (p) => {
                const delta = Boolean(p.is_liked) === nextLiked ? 0 : nextLiked ? 1 : -1;
                return {
                    ...p,
                    is_liked: nextLiked,
                    likes_count: Math.max(0, (p.likes_count || 0) + delta),
                };
            });
        },
        [updatePostInCache]
    );

    const handleBookmarkSync = useCallback(
        (postId, nextBookmarked) => {
            updatePostInCache(postId, (p) => ({
                ...p,
                is_bookmarked: nextBookmarked,
            }));
        },
        [updatePostInCache]
    );

    const handleShareSync = useCallback(
        (postId, newPost) => {
            updatePostInCache(postId, (p) => ({
                ...p,
                share_count: (p.share_count || 0) + 1,
            }));
            if (newPost && getId(newPost)) {
                queryClient.setQueryData(['feed', 'home'], (old) => {
                    if (!old?.pages?.length) return old;
                    return {
                        ...old,
                        pages: [[newPost, ...old.pages[0]], ...old.pages.slice(1)],
                    };
                });
            }
        },
        [queryClient, updatePostInCache]
    );

    const handleDeleteSync = useCallback(
        (postId) => {
            queryClient.setQueryData(['feed', 'home'], (old) => {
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

    const handleStoryClick = (groups, index) => {
        const sanitizedGroups = (groups || [])
            .map((group) => ({
                ...group,
                stories: (group.stories || []).filter(isStoryPlayable),
            }))
            .filter((group) => group.stories.length > 0);

        const clickedGroup = groups?.[index];
        const clickedId = getGroupId(clickedGroup);
        const newIndex = sanitizedGroups.findIndex((g) => getGroupId(g) === clickedId);

        if (newIndex !== -1) {
            setActiveStoryGroups(sanitizedGroups);
            setInitialStoryIndex(newIndex);
        }
    };

    const handleStoryViewed = useCallback((storyId) => {
        setViewedStoryIds((prev) => {
            if (prev.has(storyId)) return prev;
            const next = new Set(prev);
            next.add(storyId);
            return next;
        });
    }, []);

    const handleStoryDeleted = useCallback((storyId) => {
        setDeletedStoryIds((prev) => {
            const next = new Set(prev);
            next.add(storyId);
            return next;
        });
        setStoryRefreshKey((k) => k + 1);
    }, []);

    const userDisplayName =
        `${user?.first_name || ''} ${user?.last_name || ''}`.trim() || user?.username || 'You';

    return (
        <>
            <div className="max-w-[1100px] mx-auto px-4 py-6 sm:py-8 flex gap-8">
                <div className="flex-1 min-w-0 max-w-[650px] mx-auto lg:mx-0 space-y-6 sm:space-y-8">
                    {/* Feed Toggle */}
                    <nav
                        aria-label="Feed view"
                        className="flex bg-bg-muted p-1.5 rounded-2xl border border-border-default"
                    >
                        <span
                            aria-current="page"
                            className="flex-1 min-h-[44px] inline-flex items-center justify-center py-2 text-sm font-bold bg-bg-surface shadow-sm rounded-xl text-brand-primary font-display tracking-tight"
                        >
                            Latest
                        </span>
                        <Link
                            href="/timeline"
                            className="flex-1 min-h-[44px] inline-flex items-center justify-center py-2 text-sm font-bold text-text-secondary hover:text-brand-primary rounded-xl transition-colors font-display tracking-tight"
                        >
                            Following
                        </Link>
                    </nav>

                    <StoryTray
                        onStoryClick={handleStoryClick}
                        refreshKey={storyRefreshKey}
                        viewedStoryIds={viewedStoryIds}
                        deletedStoryIds={deletedStoryIds}
                    />

                    {isLoading ? (
                        <div className="space-y-6" aria-label="Loading posts">
                            {[1, 2, 3].map((i) => (
                                <div
                                    key={i}
                                    className="rounded-3xl border border-border-default bg-bg-surface p-5 space-y-4 max-w-xl mx-auto"
                                >
                                    <div className="flex items-center gap-3">
                                        <Skeleton variant="circle" className="size-11 shrink-0" />
                                        <div className="space-y-2 flex-1">
                                            <Skeleton variant="text" className="h-4 w-32" />
                                            <Skeleton variant="text" className="h-3 w-24" />
                                        </div>
                                    </div>
                                    <Skeleton variant="text" className="h-4 w-3/4" />
                                    <Skeleton variant="rect" className="h-[340px] w-full rounded-2xl" />
                                </div>
                            ))}
                        </div>
                    ) : isError && posts.length === 0 ? (
                        <div
                            role="alert"
                            className="rounded-3xl border border-border-default bg-bg-surface p-8 text-center space-y-4 max-w-xl mx-auto"
                        >
                            <h2 className="font-display text-xl font-bold text-text-primary">
                                Could not load your feed
                            </h2>
                            <p className="text-sm text-text-secondary">
                                {extractApiError(error, 'Please check your connection and try again.')}
                            </p>
                            <button
                                type="button"
                                onClick={() => refetch()}
                                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-brand-primary px-5 text-sm font-bold text-on-brand hover:bg-primary-hover transition-colors"
                            >
                                <RefreshCw className="size-4" aria-hidden="true" />
                                Retry
                            </button>
                        </div>
                    ) : posts.length === 0 ? (
                        <div className="rounded-3xl border border-border-default bg-bg-surface p-12 text-center space-y-4 max-w-xl mx-auto">
                            <h2 className="font-display text-xl font-bold text-text-primary">
                                No posts yet
                            </h2>
                            <p className="text-sm text-text-secondary">
                                Explore trending creators or share your first post with the community.
                            </p>
                            <div className="flex flex-wrap justify-center gap-3 pt-2">
                                <Link
                                    href="/explore"
                                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border-default px-5 text-sm font-bold text-text-primary hover:bg-bg-muted transition-colors"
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
                    ) : (
                        <>
                            <motion.div
                                variants={containerVariants}
                                initial="hidden"
                                animate="visible"
                                className="flex flex-col"
                            >
                                {posts.map((post) => (
                                    <motion.div key={getId(post)} variants={itemVariants}>
                                        <PostCard
                                            post={post}
                                            onLike={handleLikeSync}
                                            onBookmark={handleBookmarkSync}
                                            onShare={handleShareSync}
                                            onDelete={handleDeleteSync}
                                            onComment={() => setSelectedPost(post)}
                                            onMediaClick={setSelectedPost}
                                        />
                                    </motion.div>
                                ))}
                            </motion.div>

                            {isFetchNextPageError && (
                                <div role="alert" className="text-center space-y-2 py-2">
                                    <p className="text-xs text-text-secondary">
                                        {extractApiError(error, 'Failed to load more posts.')}
                                    </p>
                                </div>
                            )}

                            {hasNextPage && (
                                <div className="py-4 flex justify-center">
                                    <button
                                        type="button"
                                        aria-label="Load more posts"
                                        onClick={() => fetchNextPage()}
                                        disabled={isFetchingNextPage}
                                        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-border-default bg-bg-surface px-6 py-2.5 text-sm font-bold text-text-primary hover:bg-bg-muted transition-colors disabled:opacity-60"
                                    >
                                        {isFetchingNextPage ? (
                                            <>
                                                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                                                Loading…
                                            </>
                                        ) : isFetchNextPageError ? (
                                            'Retry loading more'
                                        ) : (
                                            'Load More'
                                        )}
                                    </button>
                                </div>
                            )}
                        </>
                    )}
                </div>

                {/* Desktop Sidebar */}
                <aside className="hidden lg:block w-[320px] shrink-0 space-y-8 sticky top-20 h-fit">
                    {isLoading ? (
                        <div className="space-y-8">
                            <div className="flex items-center gap-3 px-2">
                                <Skeleton variant="circle" className="size-12 shrink-0" />
                                <div className="flex-1 space-y-2">
                                    <Skeleton variant="text" className="h-4 w-28" />
                                    <Skeleton variant="text" className="h-3 w-20" />
                                </div>
                            </div>
                        </div>
                    ) : (
                        <div className="flex items-center gap-3 px-2">
                            <Link href="/profile" className="shrink-0">
                                <UserAvatar
                                    src={user?.avatar_url || user?.profile_image}
                                    name={userDisplayName}
                                    alt={`${userDisplayName} profile picture`}
                                    size={48}
                                />
                            </Link>
                            <div className="flex-1 min-w-0">
                                <p className="font-bold text-sm text-text-primary truncate">{userDisplayName}</p>
                                {user?.username && (
                                    <p className="text-xs text-text-secondary truncate">@{user.username}</p>
                                )}
                            </div>
                            <Link
                                href="/profile"
                                className="inline-flex min-h-[44px] items-center px-2 text-xs font-bold text-brand-primary hover:underline"
                            >
                                Profile
                            </Link>
                        </div>
                    )}

                    <SuggestedUsers />
                    <TrendingHashtags />

                    <footer className="px-2 pt-4 border-t border-border-default space-y-3">
                        <nav aria-label="Legal" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-secondary">
                            <Link href="/privacy" className="inline-flex min-h-[44px] items-center hover:underline">
                                Privacy
                            </Link>
                            <Link href="/terms" className="inline-flex min-h-[44px] items-center hover:underline">
                                Terms
                            </Link>
                        </nav>
                        <p className="text-xs text-text-tertiary font-semibold">© 2026 Aura</p>
                    </footer>
                </aside>
            </div>

            <CreateFAB />

            {activeStoryGroups && (
                <StoryViewer
                    storyGroups={activeStoryGroups}
                    initialGroupIndex={initialStoryIndex}
                    onClose={() => setActiveStoryGroups(null)}
                    onStoryViewed={handleStoryViewed}
                    onStoryDeleted={handleStoryDeleted}
                />
            )}

            {selectedPost && (
                <PostDetailModal
                    post={selectedPost}
                    onClose={() => setSelectedPost(null)}
                    onLike={handleLikeSync}
                    onBookmark={handleBookmarkSync}
                    onShare={handleShareSync}
                    onDelete={handleDeleteSync}
                />
            )}
        </>
    );
};

export default Home;
