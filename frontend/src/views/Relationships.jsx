"use client";
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from '../api/axios';
import { useAuth } from '../context/AuthContext';
import {
    AlertCircle,
    Loader2,
    Search,
    Shield,
    ShieldOff,
    UserCheck,
    UserMinus,
    UserPlus,
    UserX,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import CreateFAB from '../components/CreateFAB';
import UserAvatar from '../components/UserAvatar';
import Dialog from '../components/ui/Dialog';
import SEO from '../components/SEO';
import { useToast } from '../components/ui/ToastProvider';
import { getId } from '../utils/ids';
import { extractApiError } from '../utils/errors';

const RELATIONSHIP_TABS = [
    { id: 'followers', label: 'Followers', icon: UserCheck },
    { id: 'following', label: 'Following', icon: UserPlus },
    { id: 'requests', label: 'Requests', icon: UserPlus },
    { id: 'blocked', label: 'Blocked', icon: Shield },
];

const VALID_TAB_IDS = new Set(RELATIONSHIP_TABS.map((t) => t.id));

function normalizeRow(item) {
    const u = item?.follower || item?.target || item || {};
    const id = getId(u) || (item?.user_id ? String(item.user_id) : '');
    const username = u.username || '';
    const fullName =
        u.full_name || [u.first_name, u.last_name].filter(Boolean).join(' ') || '';
    const avatarUrl = u.avatar_url || null;
    const isFollowingViewer = Boolean(
        item?.is_following_viewer ?? u?.is_following_viewer
    );
    return { id, username, fullName, avatarUrl, isFollowingViewer };
}

const Relationships = () => {
    const { user } = useAuth();
    const router = useRouter();
    const searchParams = useSearchParams();
    const toast = useToast();

    const currentUserId = getId(user);

    const getTabFromParams = useCallback((params) => {
        const raw = params?.get('tab') || 'followers';
        return VALID_TAB_IDS.has(raw) ? raw : 'followers';
    }, []);

    const [activeTab, setActiveTab] = useState(() => getTabFromParams(searchParams));
    const [data, setData] = useState([]);
    const [nextCursor, setNextCursor] = useState(null);
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [error, setError] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const [busyIds, setBusyIds] = useState(() => new Set());
    const [followerDialogTarget, setFollowerDialogTarget] = useState(null);
    const [dialogBusyAction, setDialogBusyAction] = useState('');

    // Keep activeTab synced when URL query string changes externally
    useEffect(() => {
        const urlTab = getTabFromParams(searchParams);
        setActiveTab((prev) => (prev !== urlTab ? urlTab : prev));
    }, [searchParams, getTabFromParams]);

    const handleTabChange = (tabId) => {
        setActiveTab(tabId);
        router.replace(`/relationships?tab=${tabId}`);
    };

    const getEndpoint = useCallback(
        (tab) => {
            switch (tab) {
                case 'followers':
                    return currentUserId ? `/users/${currentUserId}/followers` : null;
                case 'following':
                    return currentUserId ? `/users/${currentUserId}/following` : null;
                case 'requests':
                    return '/users/requests/pending';
                case 'blocked':
                    return '/users/blocked';
                default:
                    return null;
            }
        },
        [currentUserId]
    );

    const fetchList = useCallback(
        async (cursor = null) => {
            const endpoint = getEndpoint(activeTab);
            if (!endpoint) {
                setLoading(false);
                return;
            }
            if (cursor) {
                setLoadingMore(true);
            } else {
                setLoading(true);
                setError('');
            }

            try {
                const res = await axios.get(endpoint, {
                    params: cursor ? { cursor, limit: 20 } : { limit: 20 },
                });
                const items = Array.isArray(res.data)
                    ? res.data
                    : res.data?.items || [];
                const cursorVal = Array.isArray(res.data)
                    ? null
                    : res.data?.next_cursor || null;

                if (cursor) {
                    setData((prev) => [...prev, ...items]);
                } else {
                    setData(items);
                }
                setNextCursor(cursorVal);
            } catch (err) {
                const msg = extractApiError(err, `Failed to load ${activeTab}.`);
                setError(msg);
                if (!cursor) setData([]);
            } finally {
                setLoading(false);
                setLoadingMore(false);
            }
        },
        [activeTab, getEndpoint]
    );

    useEffect(() => {
        fetchList(null);
    }, [fetchList]);

    const setRowBusy = (targetId, busy) => {
        setBusyIds((prev) => {
            const next = new Set(prev);
            if (busy) next.add(targetId);
            else next.delete(targetId);
            return next;
        });
    };

    const removeRowLocally = (targetId) => {
        setData((prev) => prev.filter((item) => normalizeRow(item).id !== targetId));
    };

    const handleRequestAction = async (row, action) => {
        setRowBusy(row.id, true);
        try {
            await axios.post(`/users/requests/${row.id}/action`, { action });
            removeRowLocally(row.id);
            toast.success(
                action === 'accept'
                    ? `Accepted @${row.username}'s follow request.`
                    : `Declined @${row.username}'s follow request.`
            );
        } catch (err) {
            toast.error(extractApiError(err, 'Failed to respond to request.'));
        } finally {
            setRowBusy(row.id, false);
        }
    };

    const handleUnfollow = async (row) => {
        setRowBusy(row.id, true);
        try {
            await axios.delete(`/users/${row.id}/follow`);
            removeRowLocally(row.id);
            toast.info(`Unfollowed @${row.username}.`);
        } catch (err) {
            toast.error(extractApiError(err, 'Failed to unfollow user.'));
        } finally {
            setRowBusy(row.id, false);
        }
    };

    const handleUnblock = async (row) => {
        setRowBusy(row.id, true);
        try {
            await axios.delete(`/users/${row.id}/block`);
            removeRowLocally(row.id);
            toast.success(`Unblocked @${row.username}.`);
        } catch (err) {
            toast.error(extractApiError(err, 'Failed to unblock user.'));
        } finally {
            setRowBusy(row.id, false);
        }
    };

    const handleRemoveFollower = async () => {
        if (!followerDialogTarget) return;
        const target = followerDialogTarget;
        setDialogBusyAction('remove');
        setRowBusy(target.id, true);
        try {
            await axios.delete(`/users/followers/${target.id}`);
            removeRowLocally(target.id);
            setFollowerDialogTarget(null);
            toast.info(`Removed @${target.username} from your followers.`);
        } catch (err) {
            toast.error(extractApiError(err, 'Failed to remove follower.'));
        } finally {
            setDialogBusyAction('');
            setRowBusy(target.id, false);
        }
    };

    const handleBlockFollower = async () => {
        if (!followerDialogTarget) return;
        const target = followerDialogTarget;
        setDialogBusyAction('block');
        setRowBusy(target.id, true);
        try {
            await axios.post(`/users/${target.id}/block`);
            removeRowLocally(target.id);
            setFollowerDialogTarget(null);
            toast.success(`Blocked @${target.username}.`);
        } catch (err) {
            toast.error(extractApiError(err, 'Failed to block user.'));
        } finally {
            setDialogBusyAction('');
            setRowBusy(target.id, false);
        }
    };

    const filteredRows = useMemo(() => {
        const seen = new Set();
        const query = searchQuery.trim().toLowerCase();
        const rows = [];
        for (const item of Array.isArray(data) ? data : []) {
            const row = normalizeRow(item);
            if (!row.id || seen.has(row.id)) continue;
            seen.add(row.id);
            if (
                query &&
                !row.username.toLowerCase().includes(query) &&
                !row.fullName.toLowerCase().includes(query)
            ) {
                continue;
            }
            rows.push(row);
        }
        return rows;
    }, [data, searchQuery]);

    return (
        <div className="max-w-4xl mx-auto">
            <SEO title="Connections" description="Manage your followers, following, follow requests, and blocked users." />

            <h1 className="text-2xl sm:text-3xl font-display font-bold mb-6 text-text-primary">
                Connections
            </h1>

            {/* Tabs */}
            <div
                role="tablist"
                aria-label="Connection categories"
                className="flex gap-2 overflow-x-auto pb-3 mb-5 hide-scrollbar"
            >
                {RELATIONSHIP_TABS.map((tab) => {
                    const active = activeTab === tab.id;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => handleTabChange(tab.id)}
                            className={`inline-flex min-h-[44px] items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm transition-colors whitespace-nowrap ${
                                active
                                    ? 'bg-brand-primary text-on-brand shadow-md'
                                    : 'bg-bg-surface border border-border-default text-text-secondary hover:bg-bg-muted hover:text-text-primary'
                            }`}
                        >
                            <tab.icon className="size-4" aria-hidden="true" />
                            <span>{tab.label}</span>
                        </button>
                    );
                })}
            </div>

            {/* Search */}
            <div className="relative mb-6">
                <Search
                    className="absolute left-4 top-1/2 -translate-y-1/2 size-5 text-text-tertiary pointer-events-none"
                    aria-hidden="true"
                />
                <input
                    type="search"
                    aria-label={`Search ${activeTab}`}
                    placeholder={`Search ${activeTab}...`}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full min-h-[48px] pl-12 pr-4 py-3 rounded-2xl bg-bg-surface border border-border-ui focus:outline-none focus:ring-2 focus:ring-brand-primary focus:border-brand-primary transition-colors text-text-primary placeholder:text-text-tertiary text-sm"
                />
            </div>

            {/* Error State */}
            {error && !loading && (
                <div
                    role="alert"
                    className="mb-6 p-5 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 flex flex-wrap items-center justify-between gap-3 text-red-900 dark:text-red-200 text-sm"
                >
                    <span className="flex items-center gap-2.5">
                        <AlertCircle className="size-5 shrink-0" aria-hidden="true" />
                        {error}
                    </span>
                    <button
                        type="button"
                        onClick={() => fetchList(null)}
                        className="min-h-[40px] px-4 py-1.5 rounded-xl bg-red-800 hover:bg-red-900 text-white font-semibold text-xs"
                    >
                        Retry
                    </button>
                </div>
            )}

            {/* Content */}
            {loading ? (
                <div className="flex justify-center py-20">
                    <Loader2 className="size-8 text-brand-primary animate-spin" aria-label={`Loading ${activeTab}`} />
                </div>
            ) : filteredRows.length === 0 && !error ? (
                <div className="text-center py-20 text-text-secondary bg-bg-surface rounded-3xl border border-border-default border-dashed space-y-2">
                    <div className="flex justify-center">
                        <UserX className="size-12 opacity-50" aria-hidden="true" />
                    </div>
                    <p className="text-sm font-medium">No {activeTab} found</p>
                </div>
            ) : (
                <div className="grid gap-3">
                    <AnimatePresence mode="popLayout">
                        {filteredRows.map((row) => {
                            const isBusy = busyIds.has(row.id);
                            return (
                                <motion.div
                                    key={row.id}
                                    layout
                                    initial={{ opacity: 0, scale: 0.98 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    exit={{ opacity: 0, scale: 0.96 }}
                                    className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 p-4 bg-bg-surface border border-border-default rounded-2xl"
                                >
                                    <Link
                                        href={row.username ? `/profile/${row.username}` : '#'}
                                        className="flex items-center gap-3.5 min-w-0 flex-1"
                                    >
                                        <UserAvatar
                                            src={row.avatarUrl}
                                            name={row.fullName || row.username}
                                            alt={row.username || 'User'}
                                            size={48}
                                            className="border border-border-default"
                                        />
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span className="font-bold text-text-primary text-sm truncate">
                                                    @{row.username || 'unknown'}
                                                </span>
                                                {row.isFollowingViewer && activeTab !== 'followers' && activeTab !== 'blocked' && (
                                                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-bg-muted text-text-secondary border border-border-default">
                                                        Follows you
                                                    </span>
                                                )}
                                            </div>
                                            {row.fullName && (
                                                <p className="text-xs text-text-secondary truncate">
                                                    {row.fullName}
                                                </p>
                                            )}
                                        </div>
                                    </Link>

                                    <div className="flex items-center gap-2 shrink-0">
                                        {activeTab === 'requests' && (
                                            <>
                                                <button
                                                    type="button"
                                                    disabled={isBusy}
                                                    onClick={() => handleRequestAction(row, 'accept')}
                                                    className="min-h-[44px] px-4 py-2 bg-brand-primary hover:bg-primary-hover text-on-brand text-sm font-bold rounded-xl transition-colors flex items-center gap-1.5 disabled:opacity-60"
                                                >
                                                    {isBusy && (
                                                        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                                                    )}
                                                    Accept
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={isBusy}
                                                    onClick={() => handleRequestAction(row, 'decline')}
                                                    className="min-h-[44px] px-4 py-2 bg-bg-muted hover:bg-bg-subtle text-text-primary border border-border-default text-sm font-bold rounded-xl transition-colors disabled:opacity-60"
                                                >
                                                    Decline
                                                </button>
                                            </>
                                        )}

                                        {activeTab === 'following' && (
                                            <button
                                                type="button"
                                                disabled={isBusy}
                                                onClick={() => handleUnfollow(row)}
                                                className="min-h-[44px] px-4 py-2 bg-bg-muted hover:bg-red-50 hover:text-red-800 dark:hover:bg-red-950/40 dark:hover:text-red-300 text-text-primary border border-border-default text-sm font-bold rounded-xl transition-colors flex items-center gap-1.5 disabled:opacity-60"
                                            >
                                                {isBusy && (
                                                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                                                )}
                                                Unfollow
                                            </button>
                                        )}

                                        {activeTab === 'followers' && (
                                            <button
                                                type="button"
                                                disabled={isBusy}
                                                onClick={() => setFollowerDialogTarget(row)}
                                                className="min-h-[44px] px-4 py-2 bg-bg-subtle hover:bg-bg-muted text-text-primary border border-border-default text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 disabled:opacity-60"
                                            >
                                                {isBusy && (
                                                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                                                )}
                                                Remove
                                            </button>
                                        )}

                                        {activeTab === 'blocked' && (
                                            <button
                                                type="button"
                                                disabled={isBusy}
                                                onClick={() => handleUnblock(row)}
                                                className="min-h-[44px] px-4 py-2 bg-bg-subtle hover:bg-bg-muted text-text-primary border border-border-default text-sm font-bold rounded-xl transition-colors flex items-center gap-1.5 disabled:opacity-60"
                                            >
                                                {isBusy ? (
                                                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                                                ) : (
                                                    <ShieldOff className="size-4" aria-hidden="true" />
                                                )}
                                                Unblock
                                            </button>
                                        )}
                                    </div>
                                </motion.div>
                            );
                        })}
                    </AnimatePresence>

                    {nextCursor && (
                        <div className="pt-4 flex justify-center">
                            <button
                                type="button"
                                disabled={loadingMore}
                                onClick={() => fetchList(nextCursor)}
                                className="min-h-[44px] px-6 py-2.5 rounded-xl bg-bg-surface hover:bg-bg-muted border border-border-default text-text-primary text-sm font-semibold transition-colors flex items-center gap-2 disabled:opacity-60"
                            >
                                {loadingMore && (
                                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                                )}
                                Load more
                            </button>
                        </div>
                    )}
                </div>
            )}

            {/* Remove Follower vs Block User Dialog */}
            <Dialog
                open={Boolean(followerDialogTarget)}
                onClose={() => {
                    if (!dialogBusyAction) setFollowerDialogTarget(null);
                }}
                title={`Manage @${followerDialogTarget?.username || ''}`}
                description="Choose whether to simply remove them as a follower or block them from interacting with you."
                className="max-w-md"
            >
                <div className="space-y-3">
                    <button
                        type="button"
                        disabled={Boolean(dialogBusyAction)}
                        onClick={handleRemoveFollower}
                        className="w-full min-h-[52px] flex items-center gap-3 px-4 py-3 rounded-xl bg-bg-subtle hover:bg-bg-muted border border-border-default text-left transition-colors disabled:opacity-60"
                    >
                        {dialogBusyAction === 'remove' ? (
                            <Loader2 className="size-5 animate-spin text-text-primary shrink-0" aria-hidden="true" />
                        ) : (
                            <UserMinus className="size-5 text-text-primary shrink-0" aria-hidden="true" />
                        )}
                        <span className="block">
                            <span className="block text-sm font-bold text-text-primary">
                                Remove follower
                            </span>
                            <span className="block text-xs text-text-secondary">
                                They won&apos;t be notified, and can request to follow you again.
                            </span>
                        </span>
                    </button>

                    <button
                        type="button"
                        disabled={Boolean(dialogBusyAction)}
                        onClick={handleBlockFollower}
                        className="w-full min-h-[52px] flex items-center gap-3 px-4 py-3 rounded-xl bg-red-800 hover:bg-red-900 text-white text-left transition-colors disabled:opacity-60"
                    >
                        {dialogBusyAction === 'block' ? (
                            <Loader2 className="size-5 animate-spin shrink-0" aria-hidden="true" />
                        ) : (
                            <Shield className="size-5 shrink-0" aria-hidden="true" />
                        )}
                        <span className="block">
                            <span className="block text-sm font-bold">
                                Block user
                            </span>
                            <span className="block text-xs text-red-100">
                                Removes follow connections in both directions and prevents future interactions.
                            </span>
                        </span>
                    </button>

                    <button
                        type="button"
                        disabled={Boolean(dialogBusyAction)}
                        onClick={() => setFollowerDialogTarget(null)}
                        className="w-full min-h-[44px] py-2 rounded-xl text-sm font-semibold text-text-secondary hover:bg-bg-muted transition-colors"
                    >
                        Cancel
                    </button>
                </div>
            </Dialog>

            <CreateFAB />
        </div>
    );
};

export default Relationships;
