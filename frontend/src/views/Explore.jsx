"use client";
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import {
    Search,
    Loader2,
    X,
    MapPin,
    Hash,
    Users,
    Heart,
    MessageCircle,
    Play,
    RefreshCw,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import axios from '../api/axios';
import PostDetailModal from '../components/PostDetailModal';
import CreateFAB from '../components/CreateFAB';
import UserAvatar from '../components/UserAvatar';
import Skeleton from '../components/Skeleton';
import { useToast } from '../components/ui/ToastProvider';
import useDebounce from '../hooks/useDebounce';
import { getId } from '../utils/ids';
import { extractApiError } from '../utils/errors';

const SEARCH_TABS = [
    { id: 'people', label: 'People', icon: Users },
    { id: 'hashtags', label: 'Hashtags', icon: Hash },
    { id: 'places', label: 'Places', icon: MapPin },
];

const MEDIA_CATEGORIES = ['All', 'Pictures', 'Videos'];
const PAGE_LIMIT = 24;

const compactCount = (value) =>
    new Intl.NumberFormat('en', {
        notation: 'compact',
        maximumFractionDigits: 1,
    }).format(Number(value) || 0);

const isLikelyVideoUrl = (url) =>
    typeof url === 'string' && /\.(mp4|mov|webm|m3u8)(\?|$)/i.test(url);

const Explore = () => {
    const searchParams = useSearchParams();
    const searchQueryString = searchParams?.toString() || '';
    const router = useRouter();
    const queryClient = useQueryClient();
    const toast = useToast();

    const params = useMemo(() => new URLSearchParams(searchQueryString), [searchQueryString]);
    const urlQuery = params.get('query') || '';
    const urlType = params.get('type') || '';
    const urlName = params.get('name') || '';
    const urlCat = MEDIA_CATEGORIES.includes(params.get('cat')) ? params.get('cat') : 'All';
    const urlTab = SEARCH_TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : '';

    const isLocationFeed = urlType === 'location' && Boolean(urlQuery);
    const isTagFeed = (urlType === 'tag' && Boolean(urlQuery)) || urlQuery.startsWith('#');

    const [searchInput, setSearchInput] = useState(
        isLocationFeed ? '' : urlQuery
    );
    const [activeTab, setActiveTab] = useState(
        urlTab || (isLocationFeed ? 'places' : isTagFeed ? 'hashtags' : 'people')
    );
    const [activeCategory, setActiveCategory] = useState(urlCat);
    const [followOverrides, setFollowOverrides] = useState({});
    const [pendingFollowIds, setPendingFollowIds] = useState(() => new Set());
    const [selectedPost, setSelectedPost] = useState(null);

    const debouncedInput = useDebounce(searchInput.trim(), 350);
    const sentinelRef = useRef(null);

    // Sync local state when URL changes (back/forward or clicking hashtag/location links)
    useEffect(() => {
        if (isLocationFeed) {
            setSearchInput('');
            setActiveTab('places');
        } else {
            setSearchInput(urlQuery);
            if (urlTab) {
                setActiveTab(urlTab);
            } else if (urlQuery.startsWith('#') || urlType === 'tag') {
                setActiveTab('hashtags');
            }
        }
        setActiveCategory(urlCat);
    }, [searchQueryString, isLocationFeed, urlQuery, urlTab, urlType, urlCat]);

    // Sync debounced input into URL when user is typing in search bar
    useEffect(() => {
        if (isLocationFeed) return;
        const normalizedUrlQuery = isLocationFeed ? '' : urlQuery;
        if (debouncedInput === normalizedUrlQuery.trim()) return;

        const nextParams = new URLSearchParams();
        if (debouncedInput) {
            nextParams.set('query', debouncedInput);
            if (debouncedInput.startsWith('#')) {
                nextParams.set('tab', 'hashtags');
                nextParams.set('type', 'tag');
            } else {
                nextParams.set('tab', activeTab);
            }
        } else {
            if (activeTab !== 'people') nextParams.set('tab', activeTab);
            if (activeCategory !== 'All') nextParams.set('cat', activeCategory);
        }
        const qs = nextParams.toString();
        router.replace(qs ? `/explore?${qs}` : '/explore');
    }, [debouncedInput, isLocationFeed, urlQuery, activeTab, activeCategory, router]);

    // Determine effective query mode
    const effectiveMode = useMemo(() => {
        if (isLocationFeed) return 'location_posts';
        if (urlQuery.startsWith('#') || (urlType === 'tag' && urlQuery)) return 'tag_posts';
        if (urlQuery.trim()) {
            if (activeTab === 'places') return 'search_places';
            if (activeTab === 'hashtags') return 'search_hashtags';
            return 'search_people';
        }
        return 'explore_grid';
    }, [isLocationFeed, urlQuery, urlType, activeTab]);

    const normalizedTag = urlQuery.replace(/^#+/, '').trim();
    const queryKey = useMemo(
        () => ['explore', effectiveMode, urlQuery.trim(), activeCategory],
        [effectiveMode, urlQuery, activeCategory]
    );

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
        queryKey,
        initialPageParam: 0,
        queryFn: async ({ pageParam }) => {
            const q = urlQuery.trim();
            let endpoint = `/discovery/explore?limit=${PAGE_LIMIT}&offset=${pageParam}`;

            if (effectiveMode === 'location_posts') {
                endpoint = `/discovery/places/${encodeURIComponent(q)}?limit=${PAGE_LIMIT}&offset=${pageParam}`;
            } else if (effectiveMode === 'tag_posts') {
                endpoint = `/discovery/tags/${encodeURIComponent(normalizedTag)}?limit=${PAGE_LIMIT}&offset=${pageParam}`;
            } else if (effectiveMode === 'search_places') {
                endpoint = `/discovery/search?q=${encodeURIComponent(q)}&type=place&limit=${PAGE_LIMIT}`;
            } else if (effectiveMode === 'search_hashtags') {
                endpoint = `/discovery/search?q=${encodeURIComponent(q.replace(/^#+/, ''))}&type=tag&limit=${PAGE_LIMIT}`;
            } else if (effectiveMode === 'search_people') {
                endpoint = `/discovery/search?q=${encodeURIComponent(q)}&type=user&limit=${PAGE_LIMIT}`;
            } else {
                if (activeCategory === 'Pictures') endpoint += '&type=image';
                else if (activeCategory === 'Videos') endpoint += '&type=video';
            }

            const res = await axios.get(endpoint);
            return Array.isArray(res.data) ? res.data : [];
        },
        getNextPageParam: (lastPage, allPages) => {
            const isPaginatedFeed =
                effectiveMode === 'explore_grid' ||
                effectiveMode === 'location_posts' ||
                effectiveMode === 'tag_posts';
            if (!isPaginatedFeed) return undefined;
            if (!Array.isArray(lastPage) || lastPage.length < PAGE_LIMIT) return undefined;
            return allPages.reduce((sum, page) => sum + (Array.isArray(page) ? page.length : 0), 0);
        },
    });

    const items = useMemo(() => {
        const seen = new Set();
        const result = [];
        for (const page of data?.pages || []) {
            for (const item of page) {
                const key = getId(item) || item?.name || item?.username;
                if (!key || seen.has(String(key))) continue;
                seen.add(String(key));
                result.push(item);
            }
        }
        return result;
    }, [data]);

    // Auto-load next page via IntersectionObserver sentinel
    useEffect(() => {
        const el = sentinelRef.current;
        if (!el || !hasNextPage || isFetchingNextPage) return undefined;

        const observer = new IntersectionObserver(
            ([entry]) => {
                if (entry.isIntersecting) {
                    fetchNextPage();
                }
            },
            { rootMargin: '200px' }
        );
        observer.observe(el);
        return () => observer.disconnect();
    }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

    const updatePostInCache = useCallback(
        (postId, updater) => {
            queryClient.setQueryData(queryKey, (old) => {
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
        [queryClient, queryKey]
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
            updatePostInCache(postId, (p) => ({ ...p, is_bookmarked: nextBookmarked }));
        },
        [updatePostInCache]
    );

    const handleDeleteSync = useCallback(
        (postId) => {
            queryClient.setQueryData(queryKey, (old) => {
                if (!old?.pages) return old;
                return {
                    ...old,
                    pages: old.pages.map((page) => page.filter((p) => getId(p) !== postId)),
                };
            });
            setSelectedPost((prev) => (prev && getId(prev) === postId ? null : prev));
        },
        [queryClient, queryKey]
    );

    const handleTabChange = (tabId) => {
        setActiveTab(tabId);
        const nextParams = new URLSearchParams();
        const q = searchInput.trim();
        if (q) {
            nextParams.set('query', tabId === 'hashtags' ? q : q.replace(/^#+/, ''));
        }
        nextParams.set('tab', tabId);
        router.push(`/explore?${nextParams.toString()}`);
    };

    const handleCategoryChange = (cat) => {
        setActiveCategory(cat);
        const nextParams = new URLSearchParams();
        if (cat !== 'All') nextParams.set('cat', cat);
        const qs = nextParams.toString();
        router.push(qs ? `/explore?${qs}` : '/explore');
    };

    const clearFilters = () => {
        setSearchInput('');
        setActiveCategory('All');
        setActiveTab('people');
        router.push('/explore');
    };

    const handleSearchSubmit = (e) => {
        e.preventDefault();
        const q = searchInput.trim();
        const nextParams = new URLSearchParams();
        if (q) {
            nextParams.set('query', q);
            if (q.startsWith('#')) {
                nextParams.set('type', 'tag');
                nextParams.set('tab', 'hashtags');
            } else {
                nextParams.set('tab', activeTab);
            }
        } else if (activeCategory !== 'All') {
            nextParams.set('cat', activeCategory);
        }
        const qs = nextParams.toString();
        router.push(qs ? `/explore?${qs}` : '/explore');
    };

    const handleUserFollowToggle = async (targetUser) => {
        const userId = getId(targetUser);
        if (!userId || pendingFollowIds.has(userId)) return;

        const currentState = followOverrides[userId] || {
            is_following: Boolean(targetUser.is_following),
            is_requested: Boolean(targetUser.is_requested),
        };
        const shouldUnfollow = currentState.is_following || currentState.is_requested;

        setPendingFollowIds((prev) => {
            const next = new Set(prev);
            next.add(userId);
            return next;
        });

        try {
            if (shouldUnfollow) {
                await axios.delete(`/users/${userId}/follow`);
                setFollowOverrides((prev) => ({
                    ...prev,
                    [userId]: { is_following: false, is_requested: false },
                }));
            } else {
                const res = await axios.post(`/users/${userId}/follow`);
                const relStatus = String(res.data?.relationship_status || '').toLowerCase();
                const requested = relStatus === 'pending';
                setFollowOverrides((prev) => ({
                    ...prev,
                    [userId]: { is_following: !requested, is_requested: requested },
                }));
            }
        } catch (err) {
            toast.error(extractApiError(err, 'Could not update follow status.'));
        } finally {
            setPendingFollowIds((prev) => {
                const next = new Set(prev);
                next.delete(userId);
                return next;
            });
        }
    };

    const showPostGrid =
        effectiveMode === 'explore_grid' ||
        effectiveMode === 'location_posts' ||
        effectiveMode === 'tag_posts';

    return (
        <>
            <div className="max-w-[1000px] mx-auto px-4 py-6 sm:py-8 space-y-6">
                {/* Search Header */}
                <div className="space-y-4">
                    <form onSubmit={handleSearchSubmit} role="search" className="relative max-w-lg">
                        <label htmlFor="explore-search" className="sr-only">
                            Search people, hashtags, or places
                        </label>
                        <Search
                            className="absolute left-4 top-1/2 -translate-y-1/2 size-5 text-text-tertiary pointer-events-none"
                            aria-hidden="true"
                        />
                        <input
                            id="explore-search"
                            type="search"
                            placeholder="Search people, #hashtags, or places…"
                            value={searchInput}
                            onChange={(e) => setSearchInput(e.target.value)}
                            className="w-full min-h-[48px] pl-12 pr-12 py-3 rounded-2xl bg-bg-surface border border-border-default focus:border-border-accent outline-none transition-colors shadow-sm text-sm text-text-primary placeholder:text-text-tertiary"
                        />
                        {searchInput && (
                            <button
                                type="button"
                                onClick={clearFilters}
                                aria-label="Clear search"
                                className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-text-tertiary hover:text-text-primary hover:bg-bg-muted transition-colors"
                            >
                                <X className="size-4" aria-hidden="true" />
                            </button>
                        )}
                    </form>

                    {/* Segmented Search Tabs */}
                    <div
                        role="tablist"
                        aria-label="Search type"
                        className="inline-flex bg-bg-muted p-1 rounded-2xl border border-border-default gap-1 max-w-full overflow-x-auto hide-scrollbar"
                    >
                        {SEARCH_TABS.map(({ id, label, icon: Icon }) => {
                            const selected = activeTab === id;
                            return (
                                <button
                                    key={id}
                                    type="button"
                                    role="tab"
                                    aria-selected={selected}
                                    onClick={() => handleTabChange(id)}
                                    className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 text-xs font-bold transition-colors shrink-0 ${
                                        selected
                                            ? 'bg-bg-surface text-brand-primary shadow-sm'
                                            : 'text-text-secondary hover:text-text-primary'
                                    }`}
                                >
                                    <Icon className="size-4" aria-hidden="true" />
                                    {label}
                                </button>
                            );
                        })}
                    </div>

                    {/* Active Filter Chip (Location / Hashtag) */}
                    {(isLocationFeed || effectiveMode === 'tag_posts') && (
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-primary/10 border border-brand-primary/20 px-4 py-2 text-xs font-bold text-text-accent">
                                {isLocationFeed ? (
                                    <>
                                        <MapPin className="size-3.5" aria-hidden="true" />
                                        {urlName || 'Selected location'}
                                    </>
                                ) : (
                                    <>
                                        <Hash className="size-3.5" aria-hidden="true" />
                                        {normalizedTag}
                                    </>
                                )}
                            </span>
                            <button
                                type="button"
                                onClick={clearFilters}
                                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border-default bg-bg-surface px-4 text-xs font-bold text-text-primary hover:bg-bg-muted transition-colors"
                            >
                                <X className="size-3.5" aria-hidden="true" />
                                Clear
                            </button>
                        </div>
                    )}

                    {/* Category Filter Pills when browsing default Explore feed */}
                    {effectiveMode === 'explore_grid' && (
                        <div className="flex gap-2 overflow-x-auto pb-1 hide-scrollbar">
                            {MEDIA_CATEGORIES.map((cat) => (
                                <button
                                    key={cat}
                                    type="button"
                                    aria-pressed={activeCategory === cat}
                                    onClick={() => handleCategoryChange(cat)}
                                    className={`inline-flex min-h-[44px] items-center rounded-xl px-5 text-xs font-bold transition-colors border shrink-0 ${
                                        activeCategory === cat
                                            ? 'bg-brand-primary border-brand-primary text-on-brand shadow-sm'
                                            : 'bg-bg-surface border-border-default text-text-secondary hover:bg-bg-muted hover:text-text-primary'
                                    }`}
                                >
                                    {cat}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                {/* Main Content */}
                {isLoading ? (
                    effectiveMode === 'search_people' || effectiveMode === 'search_places' || effectiveMode === 'search_hashtags' ? (
                        <div className="space-y-3" aria-label="Loading search results">
                            {[1, 2, 3, 4].map((i) => (
                                <div key={i} className="flex items-center gap-3 rounded-2xl border border-border-default bg-bg-surface p-4">
                                    <Skeleton variant="circle" className="size-12 shrink-0" />
                                    <div className="flex-1 space-y-2">
                                        <Skeleton variant="text" className="h-4 w-36" />
                                        <Skeleton variant="text" className="h-3 w-24" />
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="grid grid-cols-3 gap-1 sm:gap-4" aria-label="Loading explore posts">
                            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
                                <Skeleton key={i} variant="rect" className="aspect-square rounded-lg sm:rounded-xl" />
                            ))}
                        </div>
                    )
                ) : isError && items.length === 0 ? (
                    <div
                        role="alert"
                        className="rounded-3xl border border-border-default bg-bg-surface p-10 text-center space-y-4"
                    >
                        <h2 className="font-display text-xl font-bold text-text-primary">
                            Could not load results
                        </h2>
                        <p className="text-sm text-text-secondary">
                            {extractApiError(error, 'Something went wrong while loading Explore.')}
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
                ) : effectiveMode === 'search_people' ? (
                    items.length === 0 ? (
                        <div className="rounded-3xl border border-border-default bg-bg-surface p-10 text-center space-y-3">
                            <p className="font-display text-lg font-bold text-text-primary">No people found</p>
                            <p className="text-sm text-text-secondary">
                                Try a different name or username.
                            </p>
                            <button
                                type="button"
                                onClick={clearFilters}
                                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border-default px-5 text-xs font-bold text-text-primary hover:bg-bg-muted transition-colors"
                            >
                                Clear search
                            </button>
                        </div>
                    ) : (
                        <div className="flex flex-col gap-2">
                            {items.map((person) => {
                                const personId = getId(person);
                                const state = followOverrides[personId] || {
                                    is_following: Boolean(person.is_following),
                                    is_requested: Boolean(person.is_requested),
                                };
                                const isPending = pendingFollowIds.has(personId);
                                const displayName = person.full_name || person.username;

                                return (
                                    <div
                                        key={personId || person.username}
                                        className="flex items-center gap-3 rounded-2xl border border-border-default bg-bg-surface p-3 sm:p-4"
                                    >
                                        <Link
                                            href={`/profile/${encodeURIComponent(person.username)}`}
                                            className="flex flex-1 min-w-0 min-h-[44px] items-center gap-3 group"
                                        >
                                            <UserAvatar
                                                src={person.avatar_url}
                                                name={displayName}
                                                alt={`${person.username} avatar`}
                                                size={48}
                                            />
                                            <div className="min-w-0">
                                                <p className="font-bold text-sm text-text-primary group-hover:underline truncate">
                                                    {displayName}
                                                </p>
                                                <p className="text-xs text-text-secondary truncate">
                                                    @{person.username}
                                                </p>
                                            </div>
                                        </Link>
                                        <button
                                            type="button"
                                            onClick={() => handleUserFollowToggle(person)}
                                            disabled={isPending}
                                            aria-pressed={state.is_following || state.is_requested}
                                            className={`inline-flex min-h-[44px] min-w-[92px] items-center justify-center rounded-xl px-4 text-xs font-bold transition-colors disabled:opacity-60 ${
                                                state.is_following || state.is_requested
                                                    ? 'border border-border-ui text-text-secondary hover:bg-bg-muted hover:text-text-primary'
                                                    : 'bg-brand-primary text-on-brand hover:bg-primary-hover'
                                            }`}
                                        >
                                            {isPending ? (
                                                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                                            ) : state.is_following ? (
                                                'Following'
                                            ) : state.is_requested ? (
                                                'Requested'
                                            ) : (
                                                'Follow'
                                            )}
                                        </button>
                                    </div>
                                );
                            })}
                        </div>
                    )
                ) : effectiveMode === 'search_hashtags' ? (
                    items.length === 0 ? (
                        <div className="rounded-3xl border border-border-default bg-bg-surface p-10 text-center space-y-3">
                            <p className="font-display text-lg font-bold text-text-primary">No hashtags found</p>
                            <p className="text-sm text-text-secondary">
                                Try searching another keyword or browse all posts.
                            </p>
                            <button
                                type="button"
                                onClick={clearFilters}
                                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border-default px-5 text-xs font-bold text-text-primary hover:bg-bg-muted transition-colors"
                            >
                                Explore all
                            </button>
                        </div>
                    ) : (
                        <div className="flex flex-col gap-2">
                            {items.map((tag) => {
                                const tagName = String(tag.name || '').replace(/^#+/, '');
                                const count = tag.post_count ?? 0;
                                return (
                                    <Link
                                        key={getId(tag) || tagName}
                                        href={`/explore?query=${encodeURIComponent(`#${tagName}`)}&type=tag&tab=hashtags`}
                                        className="flex min-h-[64px] items-center gap-4 rounded-2xl border border-border-default bg-bg-surface p-4 hover:bg-bg-muted transition-colors"
                                    >
                                        <div className="size-11 rounded-full bg-bg-subtle flex items-center justify-center text-text-accent shrink-0">
                                            <Hash className="size-5" aria-hidden="true" />
                                        </div>
                                        <div className="min-w-0">
                                            <p className="font-bold text-sm text-text-primary truncate">#{tagName}</p>
                                            <p className="text-xs text-text-secondary">
                                                {compactCount(count)} {count === 1 ? 'post' : 'posts'}
                                            </p>
                                        </div>
                                    </Link>
                                );
                            })}
                        </div>
                    )
                ) : effectiveMode === 'search_places' ? (
                    items.length === 0 ? (
                        <div className="rounded-3xl border border-border-default bg-bg-surface p-10 text-center space-y-3">
                            <p className="font-display text-lg font-bold text-text-primary">No places found</p>
                            <p className="text-sm text-text-secondary">
                                Try searching for a neighborhood, city, or venue.
                            </p>
                            <button
                                type="button"
                                onClick={clearFilters}
                                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border-default px-5 text-xs font-bold text-text-primary hover:bg-bg-muted transition-colors"
                            >
                                Clear search
                            </button>
                        </div>
                    ) : (
                        <div className="flex flex-col gap-2">
                            {items.map((place) => {
                                const placeId = getId(place);
                                return (
                                    <button
                                        key={placeId || place.name}
                                        type="button"
                                        onClick={() =>
                                            router.push(
                                                `/explore?query=${encodeURIComponent(placeId)}&type=location&name=${encodeURIComponent(place.name || '')}&tab=places`
                                            )
                                        }
                                        className="flex min-h-[64px] w-full items-center gap-4 rounded-2xl border border-border-default bg-bg-surface p-4 text-left hover:bg-bg-muted transition-colors"
                                    >
                                        <div className="size-11 rounded-full bg-bg-subtle flex items-center justify-center text-text-accent shrink-0">
                                            <MapPin className="size-5" aria-hidden="true" />
                                        </div>
                                        <div className="min-w-0">
                                            <p className="font-bold text-sm text-text-primary truncate">{place.name}</p>
                                            {place.address && (
                                                <p className="text-xs text-text-secondary truncate">{place.address}</p>
                                            )}
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    )
                ) : items.length === 0 ? (
                    <div className="rounded-3xl border border-border-default bg-bg-surface p-12 text-center space-y-4">
                        <p className="font-display text-lg font-bold text-text-primary">No posts to show yet</p>
                        <p className="text-sm text-text-secondary">
                            {isLocationFeed
                                ? 'No posts have been tagged at this location yet.'
                                : effectiveMode === 'tag_posts'
                                    ? `No posts found for #${normalizedTag} yet.`
                                    : 'Try switching filters or share a new post.'}
                        </p>
                        <div className="flex flex-wrap justify-center gap-3">
                            {(isLocationFeed || effectiveMode === 'tag_posts' || activeCategory !== 'All') && (
                                <button
                                    type="button"
                                    onClick={clearFilters}
                                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border-default px-5 text-xs font-bold text-text-primary hover:bg-bg-muted transition-colors"
                                >
                                    Browse all
                                </button>
                            )}
                            <Link
                                href="/create/post"
                                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-brand-primary px-5 text-xs font-bold text-on-brand hover:bg-primary-hover transition-colors"
                            >
                                Create Post
                            </Link>
                        </div>
                    </div>
                ) : (
                    <>
                        <div className="grid grid-cols-3 gap-1 sm:gap-4">
                            {items.map((post) => {
                                const postId = getId(post);
                                const media = post.media?.[0];
                                const isVideo = Boolean(
                                    media?.media_type?.startsWith('video') ||
                                    media?.file_type === 'video' ||
                                    isLikelyVideoUrl(media?.view_link)
                                );
                                const rawThumb = media?.thumbnail_url;
                                const usableImageThumb =
                                    rawThumb && !isLikelyVideoUrl(rawThumb)
                                        ? rawThumb
                                        : !isVideo
                                            ? media?.view_link || media?.url
                                            : null;
                                const videoPreviewUrl = isVideo
                                    ? media?.optimized_url || media?.view_link || media?.url
                                    : null;

                                return (
                                    <button
                                        key={postId}
                                        type="button"
                                        onClick={() => setSelectedPost(post)}
                                        aria-label={post.caption ? `Open post: ${post.caption.slice(0, 60)}` : 'Open post'}
                                        className="relative group aspect-square overflow-hidden rounded-lg sm:rounded-xl bg-bg-muted shadow-sm text-left focus-visible:outline-offset-2"
                                    >
                                        {usableImageThumb ? (
                                            <img
                                                src={usableImageThumb}
                                                alt={post.caption || 'Explore post'}
                                                loading="lazy"
                                                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                                            />
                                        ) : videoPreviewUrl ? (
                                            <video
                                                src={videoPreviewUrl}
                                                preload="metadata"
                                                muted
                                                playsInline
                                                className="w-full h-full object-cover"
                                            />
                                        ) : (
                                            <div className="w-full h-full p-4 flex items-center justify-center text-center bg-gradient-to-br from-brand-primary to-brand-mid text-on-brand">
                                                <p className="text-xs sm:text-sm font-bold line-clamp-4">
                                                    {post.caption || post.content}
                                                </p>
                                            </div>
                                        )}

                                        {isVideo && (
                                            <span
                                                className="absolute top-2 right-2 inline-flex size-7 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm"
                                                aria-hidden="true"
                                            >
                                                <Play className="size-3.5 fill-current" />
                                            </span>
                                        )}

                                        <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity flex items-center justify-center gap-4 text-white">
                                            <span className="inline-flex items-center gap-1 text-xs sm:text-sm font-bold">
                                                <Heart className="size-4 fill-current" aria-hidden="true" />
                                                {compactCount(post.likes_count)}
                                            </span>
                                            <span className="inline-flex items-center gap-1 text-xs sm:text-sm font-bold">
                                                <MessageCircle className="size-4 fill-current" aria-hidden="true" />
                                                {compactCount(post.comments_count)}
                                            </span>
                                        </div>
                                    </button>
                                );
                            })}
                        </div>

                        {showPostGrid && hasNextPage && (
                            <div ref={sentinelRef} className="py-6 flex flex-col items-center gap-3">
                                {isFetchNextPageError && (
                                    <p className="text-xs text-text-secondary" role="alert">
                                        {extractApiError(error, 'Failed to load more posts.')}
                                    </p>
                                )}
                                <button
                                    type="button"
                                    onClick={() => fetchNextPage()}
                                    disabled={isFetchingNextPage}
                                    aria-label="Load more explore posts"
                                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-border-default bg-bg-surface px-5 text-xs font-bold text-text-primary hover:bg-bg-muted transition-colors disabled:opacity-60"
                                >
                                    {isFetchingNextPage ? (
                                        <>
                                            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                                            Loading more…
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

            <CreateFAB />

            {selectedPost && (
                <PostDetailModal
                    post={selectedPost}
                    onClose={() => setSelectedPost(null)}
                    onLike={handleLikeSync}
                    onBookmark={handleBookmarkSync}
                    onDelete={handleDeleteSync}
                />
            )}
        </>
    );
};

export default Explore;
