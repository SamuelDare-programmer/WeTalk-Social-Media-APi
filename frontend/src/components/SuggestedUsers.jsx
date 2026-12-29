"use client";
import React, { useState, useEffect, useCallback } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import axios from '../api/axios';
import UserAvatar from './UserAvatar';
import Skeleton from './Skeleton';
import { useToast } from './ui/ToastProvider';
import { getId } from '../utils/ids';
import { extractApiError } from '../utils/errors';

const compactCount = (value) => {
    const num = Number(value) || 0;
    return new Intl.NumberFormat('en', {
        notation: 'compact',
        maximumFractionDigits: 1,
    }).format(num);
};

const formatFollowers = (count) => {
    const num = Number(count) || 0;
    return `${compactCount(num)} ${num === 1 ? 'follower' : 'followers'}`;
};

const SuggestedUsers = () => {
    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [pendingIds, setPendingIds] = useState(() => new Set());
    const toast = useToast();

    const fetchSuggestions = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await axios.get('/discovery/suggestions?limit=5');
            const list = Array.isArray(res.data) ? res.data : [];
            setUsers(list.slice(0, 3));
        } catch (err) {
            setError(extractApiError(err, 'Unable to load suggestions.'));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchSuggestions();
    }, [fetchSuggestions]);

    const handleFollowToggle = async (targetUser) => {
        const targetId = getId(targetUser);
        if (!targetId || pendingIds.has(targetId)) return;

        const isFollowing = Boolean(targetUser.is_following);
        const isRequested = Boolean(targetUser.is_requested);
        const shouldUnfollow = isFollowing || isRequested;

        setPendingIds((prev) => {
            const next = new Set(prev);
            next.add(targetId);
            return next;
        });

        try {
            if (shouldUnfollow) {
                await axios.delete(`/users/${targetId}/follow`);
                setUsers((prev) =>
                    prev.map((u) =>
                        getId(u) === targetId
                            ? {
                                  ...u,
                                  is_following: false,
                                  is_requested: false,
                                  followers_count: isFollowing
                                      ? Math.max(0, (u.followers_count || 0) - 1)
                                      : u.followers_count,
                              }
                            : u
                    )
                );
            } else {
                const res = await axios.post(`/users/${targetId}/follow`);
                const relStatus = String(res.data?.relationship_status || '').toLowerCase();
                const requested = relStatus === 'pending';
                setUsers((prev) =>
                    prev.map((u) =>
                        getId(u) === targetId
                            ? {
                                  ...u,
                                  is_following: !requested,
                                  is_requested: requested,
                                  followers_count: requested
                                      ? u.followers_count
                                      : (u.followers_count || 0) + 1,
                              }
                            : u
                    )
                );
            }
        } catch (err) {
            toast.error(extractApiError(err, 'Could not update follow status.'));
        } finally {
            setPendingIds((prev) => {
                const next = new Set(prev);
                next.delete(targetId);
                return next;
            });
        }
    };

    if (loading) {
        return (
            <div className="space-y-4" aria-label="Loading suggested users">
                <div className="px-1">
                    <Skeleton variant="text" className="h-4 w-32" />
                </div>
                <div className="space-y-3">
                    {[1, 2, 3].map((i) => (
                        <div key={i} className="flex items-center gap-3 px-1 py-1">
                            <Skeleton variant="circle" className="size-10 shrink-0" />
                            <div className="flex-1 space-y-1.5">
                                <Skeleton variant="text" className="h-3.5 w-24" />
                                <Skeleton variant="text" className="h-3 w-16" />
                            </div>
                            <Skeleton variant="rect" className="h-9 w-20 rounded-xl" />
                        </div>
                    ))}
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="rounded-2xl border border-border-default bg-bg-surface p-4 space-y-2">
                <p className="text-sm font-bold text-text-secondary">Suggested for you</p>
                <p className="text-xs text-text-tertiary">{error}</p>
                <button
                    type="button"
                    onClick={fetchSuggestions}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-border-default px-3 text-xs font-bold text-text-primary hover:bg-bg-muted transition-colors"
                >
                    <RefreshCw className="size-3.5" aria-hidden="true" />
                    Retry
                </button>
            </div>
        );
    }

    if (users.length === 0) return null;

    return (
        <section className="space-y-3" aria-label="Suggested users">
            <div className="flex items-center justify-between px-1">
                <h3 className="text-sm font-bold text-text-secondary">Suggested for you</h3>
            </div>

            <div className="space-y-1">
                {users.map((suggestedUser) => {
                    const targetId = getId(suggestedUser);
                    const isFollowing = Boolean(suggestedUser.is_following);
                    const isRequested = Boolean(suggestedUser.is_requested);
                    const isPending = pendingIds.has(targetId);
                    const displayLabel = suggestedUser.username || 'User';

                    return (
                        <div
                            key={targetId || displayLabel}
                            className="flex items-center gap-2 rounded-xl p-1 hover:bg-bg-muted transition-colors"
                        >
                            <Link
                                href={`/profile/${encodeURIComponent(displayLabel)}`}
                                className="flex flex-1 min-w-0 min-h-[44px] items-center gap-3 rounded-lg px-1 group"
                            >
                                <UserAvatar
                                    src={suggestedUser.avatar_url}
                                    name={suggestedUser.full_name || displayLabel}
                                    alt={`${displayLabel} avatar`}
                                    size={40}
                                />
                                <div className="flex-1 min-w-0">
                                    <p className="text-xs font-bold text-text-primary truncate group-hover:underline">
                                        @{displayLabel}
                                    </p>
                                    <p className="text-xs text-text-secondary truncate">
                                        {formatFollowers(suggestedUser.followers_count)}
                                    </p>
                                </div>
                            </Link>

                            <button
                                type="button"
                                onClick={() => handleFollowToggle(suggestedUser)}
                                disabled={isPending}
                                aria-pressed={isFollowing || isRequested}
                                aria-label={
                                    isFollowing
                                        ? `Unfollow ${displayLabel}`
                                        : isRequested
                                            ? `Cancel follow request to ${displayLabel}`
                                            : `Follow ${displayLabel}`
                                }
                                className={`inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl px-3 text-xs font-bold transition-colors disabled:opacity-60 ${
                                    isFollowing || isRequested
                                        ? 'border border-border-ui text-text-secondary hover:bg-bg-surface hover:text-text-primary'
                                        : 'bg-brand-primary text-on-brand hover:bg-primary-hover'
                                }`}
                            >
                                {isPending ? (
                                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                                ) : isFollowing ? (
                                    'Following'
                                ) : isRequested ? (
                                    'Requested'
                                ) : (
                                    'Follow'
                                )}
                            </button>
                        </div>
                    );
                })}
            </div>
        </section>
    );
};

export default SuggestedUsers;
