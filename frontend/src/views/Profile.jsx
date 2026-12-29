"use client";
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import axios from '../api/axios';
import PostCard from '../components/PostCard';
import { useAuth } from '../context/AuthContext';
import {
    Bookmark,
    ChevronLeft,
    ChevronRight,
    Edit,
    Grid,
    Heart,
    Loader2,
    Lock,
    Mail,
    Play,
    UserCheck,
    UserPlus,
} from 'lucide-react';
import PostDetailModal from '../components/PostDetailModal';
import CreateFAB from '../components/CreateFAB';
import UserAvatar from '../components/UserAvatar';
import Dialog from '../components/ui/Dialog';
import SEO from '../components/SEO';
import { useToast } from '../components/ui/ToastProvider';
import { getId } from '../utils/ids';
import { extractApiError } from '../utils/errors';
import { AnimatePresence } from 'framer-motion';

function getMediaSrc(item) {
    return (
        item?.optimized_url ||
        item?.view_link ||
        item?.thumbnail_url ||
        item?.url ||
        ''
    );
}

function isVideoMedia(item) {
    return Boolean(
        item?.media_type?.startsWith('video') ||
            item?.file_type === 'video' ||
            item?.hls_url
    );
}

function deduplicateById(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    list.forEach((item) => {
        const id = getId(item);
        if (!id || !seen.has(id)) {
            if (id) seen.add(id);
            out.push(item);
        }
    });
    return out;
}

const Profile = () => {
    const { username: paramUsername } = useParams();
    const { user: currentUser } = useAuth();
    const router = useRouter();
    const toast = useToast();

    const currentUserId = getId(currentUser);
    const currentUsername = currentUser?.username || '';
    const username = paramUsername || currentUsername;
    const isOwner = Boolean(currentUsername && username === currentUsername);

    const [profileUser, setProfileUser] = useState(null);
    const [posts, setPosts] = useState([]);
    const [media, setMedia] = useState([]);
    const [likedPosts, setLikedPosts] = useState([]);
    const [savedPosts, setSavedPosts] = useState([]);

    const [mediaLoaded, setMediaLoaded] = useState(false);
    const [likesLoaded, setLikesLoaded] = useState(false);
    const [savedLoaded, setSavedLoaded] = useState(false);
    const [tabLoading, setTabLoading] = useState(false);
    const [tabError, setTabError] = useState('');

    const [isFollowing, setIsFollowing] = useState(false);
    const [isRequested, setIsRequested] = useState(false);
    const [followBusy, setFollowBusy] = useState(false);
    const [messageBusy, setMessageBusy] = useState(false);
    const [isPrivateRestricted, setIsPrivateRestricted] = useState(false);

    const [loading, setLoading] = useState(true);
    const [profileError, setProfileError] = useState('');
    const [activeTab, setActiveTab] = useState('posts');
    const [selectedPost, setSelectedPost] = useState(null);
    const [showAvatarModal, setShowAvatarModal] = useState(false);
    const [selectedMediaIndex, setSelectedMediaIndex] = useState(null);

    const touchStartXRef = useRef(null);

    // Reset all profile & tab state cleanly whenever the target username changes
    useEffect(() => {
        setActiveTab('posts');
        setProfileUser(null);
        setPosts([]);
        setMedia([]);
        setLikedPosts([]);
        setSavedPosts([]);
        setMediaLoaded(false);
        setLikesLoaded(false);
        setSavedLoaded(false);
        setTabLoading(false);
        setTabError('');
        setIsFollowing(false);
        setIsRequested(false);
        setIsPrivateRestricted(false);
        setProfileError('');
        setSelectedPost(null);
        setSelectedMediaIndex(null);
        setShowAvatarModal(false);
    }, [username]);

    // Fetch profile and initial posts
    useEffect(() => {
        if (!username || username === 'undefined') {
            setLoading(false);
            return;
        }

        let active = true;
        const fetchProfile = async () => {
            setLoading(true);
            setProfileError('');
            try {
                const isSelfRoute =
                    !paramUsername || (currentUsername && paramUsername === currentUsername);
                const userRes = isSelfRoute
                    ? await axios.get('/auth/users/me')
                    : await axios.get(`/auth/users/${encodeURIComponent(username)}`);

                if (!active) return;
                const fetchedUser = userRes.data;
                setProfileUser(fetchedUser);

                const targetId = getId(fetchedUser);
                let followingState = Boolean(fetchedUser?.is_following);
                let requestedState = Boolean(fetchedUser?.is_requested);

                if (
                    !isSelfRoute &&
                    currentUserId &&
                    fetchedUser?.is_following === undefined &&
                    fetchedUser?.username
                ) {
                    try {
                        const searchRes = await axios.get('/discovery/search', {
                            params: { q: fetchedUser.username, type: 'user' },
                        });
                        const found = Array.isArray(searchRes.data)
                            ? searchRes.data.find((u) => u.username === fetchedUser.username)
                            : null;
                        if (found) {
                            followingState = Boolean(found.is_following);
                            requestedState = Boolean(found.is_requested);
                        }
                    } catch {
                        // Non-fatal fallback lookup
                    }
                }

                if (!active) return;
                setIsFollowing(followingState);
                setIsRequested(requestedState);

                const restricted =
                    !isSelfRoute && Boolean(fetchedUser?.is_private) && !followingState;
                setIsPrivateRestricted(restricted);

                if (!restricted && targetId) {
                    try {
                        const postsRes = await axios.get(`/posts/user/${targetId}`, {
                            params: { limit: 20 },
                        });
                        if (!active) return;
                        const items = Array.isArray(postsRes.data)
                            ? postsRes.data
                            : postsRes.data?.items || [];
                        setPosts(deduplicateById(items));
                    } catch (postErr) {
                        if (!active) return;
                        if (postErr.response?.status === 403) {
                            setIsPrivateRestricted(true);
                        } else {
                            setTabError(extractApiError(postErr, 'Failed to load posts.'));
                        }
                    }
                }
            } catch (err) {
                if (!active) return;
                setProfileError(extractApiError(err, 'User not found.'));
            } finally {
                if (active) setLoading(false);
            }
        };

        fetchProfile();
        return () => {
            active = false;
        };
    }, [username, paramUsername, currentUsername, currentUserId]);

    const profileUserId = getId(profileUser);

    // Fetch media tab
    useEffect(() => {
        if (activeTab !== 'media' || mediaLoaded || !profileUserId || isPrivateRestricted) return;
        let active = true;
        const fetchMedia = async () => {
            setTabLoading(true);
            setTabError('');
            try {
                const res = await axios.get(`/posts/media/user/${profileUserId}`);
                if (!active) return;
                const items = Array.isArray(res.data) ? res.data : res.data?.items || [];
                setMedia(deduplicateById(items));
                setMediaLoaded(true);
            } catch (err) {
                if (!active) return;
                if (err.response?.status === 403) {
                    setIsPrivateRestricted(true);
                } else {
                    setTabError(extractApiError(err, 'Failed to load media.'));
                }
            } finally {
                if (active) setTabLoading(false);
            }
        };
        fetchMedia();
        return () => {
            active = false;
        };
    }, [activeTab, mediaLoaded, profileUserId, isPrivateRestricted]);

    // Fetch likes tab
    useEffect(() => {
        if (activeTab !== 'likes' || likesLoaded || !profileUserId || isPrivateRestricted) return;
        let active = true;
        const fetchLikes = async () => {
            setTabLoading(true);
            setTabError('');
            try {
                const res = await axios.get(`/posts/user/${profileUserId}/likes`);
                if (!active) return;
                const items = Array.isArray(res.data) ? res.data : res.data?.items || [];
                setLikedPosts(deduplicateById(items));
                setLikesLoaded(true);
            } catch (err) {
                if (!active) return;
                if (err.response?.status === 403) {
                    setIsPrivateRestricted(true);
                } else {
                    setTabError(extractApiError(err, 'Failed to load liked posts.'));
                }
            } finally {
                if (active) setTabLoading(false);
            }
        };
        fetchLikes();
        return () => {
            active = false;
        };
    }, [activeTab, likesLoaded, profileUserId, isPrivateRestricted]);

    // Fetch saved bookmarks tab (owner only)
    useEffect(() => {
        if (activeTab !== 'saved' || savedLoaded || !isOwner) return;
        let active = true;
        const fetchSaved = async () => {
            setTabLoading(true);
            setTabError('');
            try {
                const res = await axios.get('/posts/bookmarks');
                if (!active) return;
                const items = Array.isArray(res.data) ? res.data : res.data?.items || [];
                setSavedPosts(deduplicateById(items));
                setSavedLoaded(true);
            } catch (err) {
                if (!active) return;
                setTabError(extractApiError(err, 'Failed to load saved posts.'));
            } finally {
                if (active) setTabLoading(false);
            }
        };
        fetchSaved();
        return () => {
            active = false;
        };
    }, [activeTab, savedLoaded, isOwner]);

    // Keyboard navigation for media lightbox
    useEffect(() => {
        if (selectedMediaIndex === null || media.length === 0) return;
        const handleKeyDown = (e) => {
            if (e.key === 'ArrowRight') {
                setSelectedMediaIndex((prev) => (prev === null ? null : (prev + 1) % media.length));
            } else if (e.key === 'ArrowLeft') {
                setSelectedMediaIndex((prev) =>
                    prev === null ? null : (prev - 1 + media.length) % media.length
                );
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [selectedMediaIndex, media.length]);

    const handleFollow = async () => {
        if (!profileUserId || followBusy) return;

        const prevFollowing = isFollowing;
        const prevRequested = isRequested;
        const prevFollowersCount = profileUser?.followers_count ?? 0;

        setFollowBusy(true);
        try {
            if (prevFollowing || prevRequested) {
                await axios.delete(`/users/${profileUserId}/follow`);
                setIsFollowing(false);
                setIsRequested(false);
                if (prevFollowing) {
                    setProfileUser((prev) =>
                        prev
                            ? {
                                  ...prev,
                                  followers_count: Math.max(0, (prev.followers_count ?? 0) - 1),
                              }
                            : prev
                    );
                    if (profileUser?.is_private) {
                        setIsPrivateRestricted(true);
                    }
                    toast.info(`Unfollowed @${profileUser.username}.`);
                } else {
                    toast.info('Follow request cancelled.');
                }
            } else {
                const res = await axios.post(`/users/${profileUserId}/follow`);
                const relStatus = String(
                    res.data?.relationship_status || res.data?.status || ''
                ).toLowerCase();

                if (relStatus === 'requested' || relStatus === 'pending') {
                    setIsFollowing(false);
                    setIsRequested(true);
                    toast.success('Follow request sent.');
                } else {
                    setIsFollowing(true);
                    setIsRequested(false);
                    setIsPrivateRestricted(false);
                    setProfileUser((prev) =>
                        prev
                            ? {
                                  ...prev,
                                  followers_count: (prev.followers_count ?? 0) + 1,
                              }
                            : prev
                    );
                    toast.success(`Following @${profileUser.username}.`);
                }
            }
        } catch (err) {
            setIsFollowing(prevFollowing);
            setIsRequested(prevRequested);
            setProfileUser((prev) =>
                prev ? { ...prev, followers_count: prevFollowersCount } : prev
            );
            toast.error(extractApiError(err, 'Could not update follow status.'));
        } finally {
            setFollowBusy(false);
        }
    };

    const handleMessage = async () => {
        if (!profileUserId || messageBusy) return;
        setMessageBusy(true);
        try {
            const res = await axios.post('/conversations/', {
                participant_ids: [profileUserId],
            });
            const convId = getId(res.data);
            router.push(convId ? `/messages?chatId=${encodeURIComponent(convId)}` : '/messages');
        } catch (err) {
            toast.error(extractApiError(err, 'Failed to start conversation.'));
        } finally {
            setMessageBusy(false);
        }
    };

    const handleDeletePost = useCallback((postId) => {
        setPosts((prev) => prev.filter((p) => getId(p) !== String(postId)));
        setProfileUser((prev) =>
            prev && typeof prev.posts_count === 'number'
                ? { ...prev, posts_count: Math.max(0, prev.posts_count - 1) }
                : prev
        );
    }, []);

    const handleLightboxTouchStart = (e) => {
        touchStartXRef.current = e.touches?.[0]?.clientX ?? null;
    };

    const handleLightboxTouchEnd = (e) => {
        if (touchStartXRef.current === null || media.length < 2) return;
        const endX = e.changedTouches?.[0]?.clientX;
        if (typeof endX !== 'number') return;
        const deltaX = endX - touchStartXRef.current;
        touchStartXRef.current = null;
        if (Math.abs(deltaX) > 45) {
            if (deltaX < 0) {
                setSelectedMediaIndex((prev) => (prev + 1) % media.length);
            } else {
                setSelectedMediaIndex((prev) => (prev - 1 + media.length) % media.length);
            }
        }
    };

    if (loading && !profileUser) {
        return (
            <div className="flex flex-col items-center justify-center py-20">
                <Loader2 className="size-10 text-brand-primary animate-spin" aria-label="Loading profile" />
            </div>
        );
    }

    if (!profileUser) {
        return (
            <div className="text-center py-20 space-y-4">
                <SEO title="User Not Found" />
                <h1 className="text-2xl font-display font-bold text-text-primary">
                    User not found
                </h1>
                {profileError && (
                    <p className="text-sm text-text-secondary max-w-sm mx-auto">{profileError}</p>
                )}
                <button
                    type="button"
                    onClick={() => router.push('/')}
                    className="inline-flex min-h-[44px] items-center justify-center px-6 py-2 rounded-xl bg-brand-primary hover:bg-primary-hover text-on-brand font-bold transition-colors"
                >
                    Go home
                </button>
            </div>
        );
    }

    const displayName =
        [profileUser.first_name, profileUser.last_name].filter(Boolean).join(' ') ||
        profileUser.username;
    const truePostsCount =
        typeof profileUser.posts_count === 'number'
            ? profileUser.posts_count
            : posts.length;

    const tabs = [
        { id: 'posts', icon: Grid, label: 'POSTS' },
        { id: 'media', icon: Play, label: 'MEDIA' },
        { id: 'likes', icon: Heart, label: 'LIKES' },
        ...(isOwner ? [{ id: 'saved', icon: Bookmark, label: 'SAVED' }] : []),
    ];

    const currentMediaItem =
        selectedMediaIndex !== null ? media[selectedMediaIndex] : null;

    return (
        <>
            <SEO
                title={`${displayName} (@${profileUser.username})`}
                description={profileUser.bio || `View ${displayName}'s profile on Aura.`}
            />

            <div className="animate-in fade-in duration-500">
                <div className="max-w-[820px] mx-auto">
                    {/* Profile Header */}
                    <div className="flex flex-col md:flex-row gap-6 md:gap-10 items-center md:items-start mb-10">
                        <button
                            type="button"
                            onClick={() => setShowAvatarModal(true)}
                            aria-label={`View ${displayName}'s profile photo`}
                            className="rounded-full border-4 border-bg-surface shadow-xl shrink-0 cursor-pointer hover:opacity-95 transition-opacity focus-visible:outline-border-accent"
                        >
                            <UserAvatar
                                src={profileUser.avatar_url}
                                name={displayName}
                                alt={displayName}
                                size={136}
                                className="size-32 md:size-36"
                            />
                        </button>

                        <div className="flex-1 min-w-0 text-center md:text-left">
                            <div className="flex flex-col md:flex-row md:items-center gap-3 md:gap-4 mb-4">
                                <div className="min-w-0">
                                    <div className="flex items-center justify-center md:justify-start gap-2 flex-wrap">
                                        <h1 className="text-2xl sm:text-3xl font-display font-bold text-text-primary truncate">
                                            {displayName}
                                        </h1>
                                        {profileUser.is_private && (
                                            <span
                                                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-bg-muted text-text-secondary border border-border-default"
                                                title="Private Account"
                                            >
                                                <Lock className="size-3" aria-hidden="true" />
                                                Private
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-sm text-text-secondary font-medium mt-0.5">
                                        @{profileUser.username}
                                    </p>
                                </div>

                                <div className="flex flex-wrap gap-2 justify-center md:justify-start md:ml-auto">
                                    {isOwner ? (
                                        <button
                                            type="button"
                                            onClick={() => router.push('/edit-profile')}
                                            className="inline-flex min-h-[44px] items-center gap-2 px-4 py-2 bg-bg-surface border border-border-default rounded-xl text-sm font-bold hover:bg-bg-muted transition-colors text-text-primary"
                                        >
                                            <Edit className="size-4" aria-hidden="true" />
                                            Edit Profile
                                        </button>
                                    ) : (
                                        <>
                                            <button
                                                type="button"
                                                onClick={handleFollow}
                                                disabled={followBusy}
                                                className={`inline-flex min-h-[44px] items-center gap-2 px-5 py-2 rounded-xl text-sm font-bold transition-colors shadow-sm disabled:opacity-60 ${
                                                    isFollowing
                                                        ? 'bg-emerald-800 text-white hover:bg-emerald-900'
                                                        : isRequested
                                                          ? 'bg-bg-muted text-text-primary border border-border-ui hover:bg-bg-subtle'
                                                          : 'bg-brand-primary text-on-brand hover:bg-primary-hover'
                                                }`}
                                            >
                                                {followBusy ? (
                                                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                                                ) : isFollowing ? (
                                                    <UserCheck className="size-4" aria-hidden="true" />
                                                ) : (
                                                    <UserPlus className="size-4" aria-hidden="true" />
                                                )}
                                                {isFollowing
                                                    ? 'Following'
                                                    : isRequested
                                                      ? 'Requested'
                                                      : 'Follow'}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={handleMessage}
                                                disabled={messageBusy}
                                                className="inline-flex min-h-[44px] items-center gap-2 px-4 py-2 bg-bg-surface border border-border-default rounded-xl text-sm font-bold hover:bg-bg-muted transition-colors text-text-primary disabled:opacity-60"
                                            >
                                                {messageBusy ? (
                                                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                                                ) : (
                                                    <Mail className="size-4" aria-hidden="true" />
                                                )}
                                                Message
                                            </button>
                                        </>
                                    )}
                                </div>
                            </div>

                            <div className="flex justify-center md:justify-start gap-6 sm:gap-8 mb-4 text-sm">
                                <div>
                                    <span className="font-bold text-text-primary">
                                        {truePostsCount}
                                    </span>{' '}
                                    <span className="text-text-secondary">posts</span>
                                </div>
                                {isOwner ? (
                                    <button
                                        type="button"
                                        onClick={() => router.push('/relationships?tab=followers')}
                                        className="hover:underline text-text-primary"
                                    >
                                        <span className="font-bold">
                                            {profileUser.followers_count ?? 0}
                                        </span>{' '}
                                        <span className="text-text-secondary">followers</span>
                                    </button>
                                ) : (
                                    <div>
                                        <span className="font-bold text-text-primary">
                                            {profileUser.followers_count ?? 0}
                                        </span>{' '}
                                        <span className="text-text-secondary">followers</span>
                                    </div>
                                )}
                                {isOwner ? (
                                    <button
                                        type="button"
                                        onClick={() => router.push('/relationships?tab=following')}
                                        className="hover:underline text-text-primary"
                                    >
                                        <span className="font-bold">
                                            {profileUser.following_count ?? 0}
                                        </span>{' '}
                                        <span className="text-text-secondary">following</span>
                                    </button>
                                ) : (
                                    <div>
                                        <span className="font-bold text-text-primary">
                                            {profileUser.following_count ?? 0}
                                        </span>{' '}
                                        <span className="text-text-secondary">following</span>
                                    </div>
                                )}
                            </div>

                            <p className="text-text-secondary whitespace-pre-wrap max-w-md text-sm mx-auto md:mx-0">
                                {profileUser.bio || 'No bio yet.'}
                            </p>
                        </div>
                    </div>

                    {isPrivateRestricted ? (
                        <div className="bg-bg-surface border border-border-default rounded-3xl py-16 px-6 text-center space-y-3">
                            <div className="size-16 mx-auto rounded-full bg-bg-muted border border-border-default flex items-center justify-center text-text-secondary">
                                <Lock className="size-8" aria-hidden="true" />
                            </div>
                            <h2 className="text-xl font-display font-bold text-text-primary">
                                This Account is Private
                            </h2>
                            <p className="text-sm text-text-secondary max-w-sm mx-auto">
                                Follow @{profileUser.username} to see their posts, photos, videos, and likes.
                            </p>
                        </div>
                    ) : (
                        <>
                            {/* Tabs */}
                            <div
                                role="tablist"
                                aria-label="Profile sections"
                                className="flex justify-center gap-2 sm:gap-12 border-t border-border-default mb-8"
                            >
                                {tabs.map((tab) => {
                                    const active = activeTab === tab.id;
                                    return (
                                        <button
                                            key={tab.id}
                                            type="button"
                                            role="tab"
                                            aria-selected={active}
                                            onClick={() => {
                                                setTabError('');
                                                setActiveTab(tab.id);
                                            }}
                                            className={`flex-1 md:flex-none min-h-[48px] flex items-center justify-center gap-2 px-3 py-3 border-t-2 transition-colors text-[11px] font-bold tracking-widest ${
                                                active
                                                    ? 'border-brand-primary text-text-primary'
                                                    : 'border-transparent text-text-secondary hover:text-text-primary'
                                            }`}
                                        >
                                            <tab.icon className="size-4" aria-hidden="true" />
                                            <span>{tab.label}</span>
                                        </button>
                                    );
                                })}
                            </div>

                            {tabError && (
                                <div
                                    role="alert"
                                    className="max-w-[650px] mx-auto mb-6 p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-900 dark:text-red-200 text-sm"
                                >
                                    {tabError}
                                </div>
                            )}

                            {/* Tab Panels */}
                            <div className="max-w-[650px] mx-auto">
                                {tabLoading ? (
                                    <div className="py-16 flex justify-center">
                                        <Loader2 className="size-8 text-brand-primary animate-spin" />
                                    </div>
                                ) : (
                                    <>
                                        {activeTab === 'posts' && (
                                            <div role="tabpanel" aria-label="Posts">
                                                {posts.map((post) => (
                                                    <PostCard
                                                        key={getId(post)}
                                                        post={post}
                                                        onComment={() => setSelectedPost(post)}
                                                        onDelete={handleDeletePost}
                                                        onMediaClick={setSelectedPost}
                                                    />
                                                ))}
                                                {posts.length === 0 && (
                                                    <div className="text-center py-20 text-text-secondary">
                                                        No posts yet.
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {activeTab === 'media' && (
                                            <div
                                                role="tabpanel"
                                                aria-label="Media"
                                                className="grid grid-cols-3 gap-1.5 sm:gap-3"
                                            >
                                                {media.map((item, index) => {
                                                    const src = getMediaSrc(item);
                                                    const video = isVideoMedia(item);
                                                    return (
                                                        <button
                                                            key={getId(item) || index}
                                                            type="button"
                                                            onClick={() => setSelectedMediaIndex(index)}
                                                            aria-label={`Open media ${index + 1} of ${media.length}`}
                                                            className="aspect-square bg-bg-muted overflow-hidden rounded-xl relative group cursor-pointer border border-border-default/50"
                                                        >
                                                            {video ? (
                                                                <>
                                                                    {item?.thumbnail_url ? (
                                                                        <img
                                                                            src={item.thumbnail_url}
                                                                            alt={`Video ${index + 1}`}
                                                                            className="w-full h-full object-cover"
                                                                        />
                                                                    ) : (
                                                                        <video
                                                                            src={src}
                                                                            muted
                                                                            playsInline
                                                                            preload="metadata"
                                                                            className="w-full h-full object-cover"
                                                                        />
                                                                    )}
                                                                    <span className="absolute top-2 right-2 size-7 rounded-full bg-black/60 text-white flex items-center justify-center">
                                                                        <Play className="size-3.5 fill-current" aria-hidden="true" />
                                                                    </span>
                                                                </>
                                                            ) : (
                                                                <img
                                                                    src={src}
                                                                    alt={`Media ${index + 1}`}
                                                                    loading="lazy"
                                                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                                                />
                                                            )}
                                                        </button>
                                                    );
                                                })}
                                                {media.length === 0 && (
                                                    <div className="col-span-3 text-center py-20 text-text-secondary">
                                                        No media found.
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {activeTab === 'likes' && (
                                            <div role="tabpanel" aria-label="Liked posts">
                                                {likedPosts.map((post) => (
                                                    <PostCard
                                                        key={getId(post)}
                                                        post={post}
                                                        onComment={() => setSelectedPost(post)}
                                                        onMediaClick={setSelectedPost}
                                                    />
                                                ))}
                                                {likedPosts.length === 0 && (
                                                    <div className="text-center py-20 text-text-secondary">
                                                        No liked posts yet.
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {activeTab === 'saved' && isOwner && (
                                            <div role="tabpanel" aria-label="Saved posts">
                                                {savedPosts.map((post) => (
                                                    <PostCard
                                                        key={getId(post)}
                                                        post={post}
                                                        onComment={() => setSelectedPost(post)}
                                                        onMediaClick={setSelectedPost}
                                                    />
                                                ))}
                                                {savedPosts.length === 0 && (
                                                    <div className="text-center py-20 text-text-secondary">
                                                        No saved posts yet.
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </>
                                )}
                            </div>
                        </>
                    )}
                </div>
            </div>

            <CreateFAB />

            <AnimatePresence>
                {selectedPost && (
                    <PostDetailModal
                        post={selectedPost}
                        onClose={() => setSelectedPost(null)}
                    />
                )}
            </AnimatePresence>

            {/* Avatar Lightbox Dialog */}
            <Dialog
                open={showAvatarModal}
                onClose={() => setShowAvatarModal(false)}
                title={displayName}
                description={`@${profileUser.username}`}
                className="max-w-sm"
            >
                <div className="flex justify-center py-2">
                    <UserAvatar
                        src={profileUser.avatar_url}
                        name={displayName}
                        alt={displayName}
                        size={240}
                        className="shadow-xl border-4 border-bg-base"
                    />
                </div>
            </Dialog>

            {/* Media Lightbox Dialog */}
            <Dialog
                open={selectedMediaIndex !== null && Boolean(currentMediaItem)}
                onClose={() => setSelectedMediaIndex(null)}
                title={
                    selectedMediaIndex !== null
                        ? `Media ${selectedMediaIndex + 1} of ${media.length}`
                        : 'Media'
                }
                ariaLabel="Media preview"
                overlayClassName="bg-black/90"
                className="max-w-4xl bg-bg-surface"
            >
                {currentMediaItem && (
                    <div
                        onTouchStart={handleLightboxTouchStart}
                        onTouchEnd={handleLightboxTouchEnd}
                        className="relative flex flex-col items-center gap-4"
                    >
                        <div className="relative w-full flex items-center justify-center min-h-[300px] max-h-[70vh] bg-black rounded-2xl overflow-hidden">
                            {isVideoMedia(currentMediaItem) ? (
                                <video
                                    src={getMediaSrc(currentMediaItem)}
                                    poster={currentMediaItem.thumbnail_url || undefined}
                                    className="max-w-full max-h-[70vh] object-contain"
                                    controls
                                    autoPlay
                                    playsInline
                                />
                            ) : (
                                <img
                                    src={getMediaSrc(currentMediaItem)}
                                    alt={`Media ${selectedMediaIndex + 1} of ${media.length}`}
                                    className="max-w-full max-h-[70vh] object-contain"
                                />
                            )}
                        </div>

                        {media.length > 1 && (
                            <div className="flex items-center justify-between w-full">
                                <button
                                    type="button"
                                    onClick={() =>
                                        setSelectedMediaIndex(
                                            (prev) => (prev - 1 + media.length) % media.length
                                        )
                                    }
                                    aria-label="Previous media"
                                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 px-4 rounded-xl bg-bg-muted hover:bg-bg-subtle text-text-primary text-sm font-semibold transition-colors"
                                >
                                    <ChevronLeft className="size-5" aria-hidden="true" />
                                    Previous
                                </button>
                                <span className="text-xs font-semibold text-text-secondary">
                                    {selectedMediaIndex + 1} / {media.length}
                                </span>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setSelectedMediaIndex((prev) => (prev + 1) % media.length)
                                    }
                                    aria-label="Next media"
                                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 px-4 rounded-xl bg-bg-muted hover:bg-bg-subtle text-text-primary text-sm font-semibold transition-colors"
                                >
                                    Next
                                    <ChevronRight className="size-5" aria-hidden="true" />
                                </button>
                            </div>
                        )}
                    </div>
                )}
            </Dialog>
        </>
    );
};

export default Profile;
