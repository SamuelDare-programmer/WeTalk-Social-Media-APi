"use client";
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    AlertCircle,
    Bell,
    Check,
    Heart,
    Loader2,
    MessageCircle,
    Repeat,
    Star,
    Trash2,
    UserPlus,
} from 'lucide-react';
import { AnimatePresence } from 'framer-motion';
import axios from '../api/axios';
import { getWsUrl } from '../api/config';
import { useAuth } from '../context/AuthContext';
import { useRouter } from 'next/navigation';
import PostDetailModal from '../components/PostDetailModal';
import CreateFAB from '../components/CreateFAB';
import UserAvatar from '../components/UserAvatar';
import Dialog from '../components/ui/Dialog';
import SEO from '../components/SEO';
import { useToast } from '../components/ui/ToastProvider';
import { getId, safeFormatDistanceToNow } from '../utils/ids';
import { extractApiError } from '../utils/errors';

const PAGE_SIZE = 20;

function getDateGroupLabel(value) {
    if (!value) return 'Earlier';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'Earlier';

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const diffDays = Math.floor((startOfToday.getTime() - startOfDate.getTime()) / 86400000);

    if (diffDays <= 0) return 'Today';
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return 'This Week';
    return 'Earlier';
}

const GROUP_ORDER = ['Today', 'Yesterday', 'This Week', 'Earlier'];

function broadcastUnreadCount(count) {
    if (typeof window !== 'undefined') {
        window.dispatchEvent(
            new CustomEvent('aura:notifications-updated', {
                detail: { unreadCount: Math.max(0, count) },
            })
        );
    }
}

const Notifications = () => {
    const { user } = useAuth();
    const currentUserId = getId(user);
    const router = useRouter();
    const toast = useToast();

    const [notifications, setNotifications] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [hasMore, setHasMore] = useState(false);
    const [error, setError] = useState('');
    const [unreadCount, setUnreadCount] = useState(0);
    const [selectedNotification, setSelectedNotification] = useState(null);
    const [selectedPost, setSelectedPost] = useState(null);
    const [busyRequestIds, setBusyRequestIds] = useState(() => new Set());
    const [resolvedRequests, setResolvedRequests] = useState({});
    const [deletingIds, setDeletingIds] = useState(() => new Set());

    const wsRef = useRef(null);
    const reconnectTimerRef = useRef(null);
    const reconnectAttemptsRef = useRef(0);

    const fetchNotifications = useCallback(async (offset = 0) => {
        if (offset === 0) {
            setLoading(true);
            setError('');
        } else {
            setLoadingMore(true);
        }

        try {
            const res = await axios.get('/notifications', {
                params: { limit: PAGE_SIZE, offset },
            });
            const items = Array.isArray(res.data?.items) ? res.data.items : [];
            const serverUnread = Number(res.data?.unread_count ?? 0);

            if (offset === 0) {
                setNotifications(items);
            } else {
                setNotifications((prev) => {
                    const seen = new Set(prev.map((n) => getId(n)).filter(Boolean));
                    const additions = items.filter((n) => {
                        const id = getId(n);
                        return !id || !seen.has(id);
                    });
                    return [...prev, ...additions];
                });
            }

            setHasMore(items.length >= PAGE_SIZE);
            if (Number.isFinite(serverUnread)) {
                setUnreadCount(serverUnread);
                broadcastUnreadCount(serverUnread);
            }
        } catch (err) {
            const msg = extractApiError(err, 'Failed to load notifications.');
            setError(msg);
            if (offset === 0) toast.error(msg);
        } finally {
            setLoading(false);
            setLoadingMore(false);
        }
    }, [toast]);

    useEffect(() => {
        fetchNotifications(0);
    }, [fetchNotifications]);

    // Real-time notifications WebSocket via short-lived ws-ticket
    useEffect(() => {
        if (!currentUserId || typeof window === 'undefined') return undefined;
        let cancelled = false;

        const connect = async () => {
            if (cancelled) return;
            try {
                const ticketRes = await axios.post('/auth/users/ws-ticket');
                const ticket = ticketRes.data?.ticket;
                if (!ticket || cancelled) return;

                const socket = new WebSocket(getWsUrl('/notifications/ws', ticket));
                wsRef.current = socket;

                socket.onopen = () => {
                    reconnectAttemptsRef.current = 0;
                };

                socket.onmessage = (event) => {
                    try {
                        const payload = JSON.parse(event.data);
                        const incoming =
                            payload?.notification ||
                            (payload?.type === 'new_notification' ? payload.data : null) ||
                            (payload?.id && payload?.type && payload?.actor ? payload : null);

                        if (!incoming) return;
                        const incomingId = getId(incoming);
                        if (!incomingId) return;

                        setNotifications((prev) => {
                            if (prev.some((n) => getId(n) === incomingId)) return prev;
                            return [incoming, ...prev];
                        });
                        if (!incoming.is_read) {
                            setUnreadCount((prev) => {
                                const next = prev + 1;
                                broadcastUnreadCount(next);
                                return next;
                            });
                        }
                    } catch {
                        // Ignore malformed frames
                    }
                };

                socket.onclose = () => {
                    if (cancelled) return;
                    const delay = Math.min(30000, 1000 * 2 ** reconnectAttemptsRef.current);
                    reconnectAttemptsRef.current += 1;
                    reconnectTimerRef.current = setTimeout(connect, delay);
                };

                socket.onerror = () => {
                    socket.close();
                };
            } catch {
                if (cancelled) return;
                const delay = Math.min(30000, 1000 * 2 ** reconnectAttemptsRef.current);
                reconnectAttemptsRef.current += 1;
                reconnectTimerRef.current = setTimeout(connect, delay);
            }
        };

        connect();

        return () => {
            cancelled = true;
            if (reconnectTimerRef.current) {
                clearTimeout(reconnectTimerRef.current);
                reconnectTimerRef.current = null;
            }
            if (wsRef.current) {
                wsRef.current.onclose = null;
                wsRef.current.close();
                wsRef.current = null;
            }
        };
    }, [currentUserId]);

    const markAllAsRead = async () => {
        try {
            await axios.post('/notifications/read-all');
            setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
            setUnreadCount(0);
            broadcastUnreadCount(0);
            toast.success('All notifications marked as read.');
        } catch (err) {
            toast.error(extractApiError(err, 'Failed to mark notifications as read.'));
        }
    };

    const markSingleRead = async (notif) => {
        const notifId = getId(notif);
        if (!notifId || notif.is_read) return;
        try {
            await axios.patch(`/notifications/${notifId}/read`);
            setNotifications((prev) =>
                prev.map((n) => (getId(n) === notifId ? { ...n, is_read: true } : n))
            );
            setUnreadCount((prev) => {
                const next = Math.max(0, prev - 1);
                broadcastUnreadCount(next);
                return next;
            });
        } catch {
            // Non-blocking read receipt
        }
    };

    const handleNotificationClick = async (notif) => {
        await markSingleRead(notif);

        if (notif.type === 'follow' || notif.type === 'follow_request') {
            if (notif.actor?.username) {
                router.push(`/profile/${notif.actor.username}`);
            }
        } else if (notif.type === 'message') {
            router.push('/messages');
        } else if (notif.target_id && ['like', 'comment', 'mention', 'share'].includes(notif.type)) {
            try {
                const res = await axios.get(`/posts/${notif.target_id}`);
                setSelectedPost(res.data);
            } catch {
                setSelectedNotification(notif);
            }
        } else {
            setSelectedNotification(notif);
        }
    };

    const handleFollowRequestAction = async (e, notif, action) => {
        e.stopPropagation();
        const notifId = getId(notif);
        const actorId = getId(notif.actor);
        if (!actorId || !notifId) return;

        setBusyRequestIds((prev) => new Set(prev).add(notifId));
        try {
            await axios.post(`/users/requests/${actorId}/action`, { action });
            setResolvedRequests((prev) => ({
                ...prev,
                [notifId]: action === 'accept' ? 'Accepted' : 'Declined',
            }));
            await markSingleRead(notif);
            toast.success(
                action === 'accept'
                    ? `Accepted @${notif.actor?.username || 'user'}'s request.`
                    : `Declined @${notif.actor?.username || 'user'}'s request.`
            );
        } catch (err) {
            toast.error(extractApiError(err, 'Failed to respond to follow request.'));
        } finally {
            setBusyRequestIds((prev) => {
                const next = new Set(prev);
                next.delete(notifId);
                return next;
            });
        }
    };

    const handleDeleteNotification = async (e, notif) => {
        e.stopPropagation();
        const notifId = getId(notif);
        if (!notifId) return;

        setDeletingIds((prev) => new Set(prev).add(notifId));
        try {
            await axios.delete(`/notifications/${notifId}`);
            setNotifications((prev) => prev.filter((n) => getId(n) !== notifId));
            if (!notif.is_read) {
                setUnreadCount((prev) => {
                    const next = Math.max(0, prev - 1);
                    broadcastUnreadCount(next);
                    return next;
                });
            }
            toast.info('Notification removed.');
        } catch (err) {
            toast.error(extractApiError(err, 'Failed to delete notification.'));
        } finally {
            setDeletingIds((prev) => {
                const next = new Set(prev);
                next.delete(notifId);
                return next;
            });
        }
    };

    const getIcon = (type, size = 'size-4') => {
        switch (type) {
            case 'like':
                return <Heart className={`${size} fill-red-600 text-red-600`} aria-hidden="true" />;
            case 'follow':
            case 'follow_request':
                return <UserPlus className={`${size} text-brand-primary`} aria-hidden="true" />;
            case 'comment':
                return <MessageCircle className={`${size} text-emerald-700 dark:text-emerald-400`} aria-hidden="true" />;
            case 'message':
                return <MessageCircle className={`${size} text-brand-mid`} aria-hidden="true" />;
            case 'mention':
                return (
                    <span
                        aria-hidden="true"
                        className={`${size === 'size-4' ? 'text-xs' : 'text-2xl'} font-bold text-brand-primary`}
                    >
                        @
                    </span>
                );
            case 'share':
                return <Repeat className={`${size} text-emerald-700 dark:text-emerald-400`} aria-hidden="true" />;
            default:
                return <Star className={`${size} text-accent-gold`} aria-hidden="true" />;
        }
    };

    const getPreviewText = (notif) => {
        return notif?.metadata?.content || notif?.metadata?.preview || '';
    };

    const getContent = (notif) => {
        const preview = getPreviewText(notif);
        switch (notif.type) {
            case 'like':
                return 'liked your post.';
            case 'follow':
                return 'started following you.';
            case 'follow_request':
                return 'requested to follow you.';
            case 'comment':
                return preview ? `commented: "${preview}"` : 'commented on your post.';
            case 'message':
                return preview ? `sent you a message: "${preview}"` : 'sent you a message.';
            case 'mention':
                return preview ? `mentioned you: "${preview}"` : 'mentioned you.';
            case 'share':
                return 'shared your post.';
            default:
                return 'interacted with you.';
        }
    };

    const groupedNotifications = useMemo(() => {
        const groups = { Today: [], Yesterday: [], 'This Week': [], Earlier: [] };
        notifications.forEach((n) => {
            const label = getDateGroupLabel(n.created_at);
            groups[label].push(n);
        });
        return GROUP_ORDER.filter((label) => groups[label].length > 0).map((label) => ({
            label,
            items: groups[label],
        }));
    }, [notifications]);

    return (
        <>
            <SEO title="Notifications" description="See likes, comments, follow requests, messages, and mentions on Aura." />

            <div className="max-w-[680px] mx-auto">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                    <div className="flex items-center gap-2.5">
                        <h1 className="text-2xl sm:text-3xl font-display font-bold text-text-primary">
                            Notifications
                        </h1>
                        {unreadCount > 0 && (
                            <span className="bg-brand-primary text-on-brand text-xs font-bold px-2.5 py-0.5 rounded-full">
                                {unreadCount > 99 ? '99+' : unreadCount}
                            </span>
                        )}
                    </div>
                    {unreadCount > 0 && (
                        <button
                            type="button"
                            onClick={markAllAsRead}
                            className="inline-flex min-h-[44px] items-center gap-1.5 px-3 text-xs font-bold text-text-accent hover:underline"
                        >
                            <Check className="size-4" aria-hidden="true" />
                            Mark all as read
                        </button>
                    )}
                </div>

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
                            onClick={() => fetchNotifications(0)}
                            className="min-h-[40px] px-4 py-1.5 rounded-xl bg-red-800 hover:bg-red-900 text-white font-semibold text-xs"
                        >
                            Retry
                        </button>
                    </div>
                )}

                <div className="bg-bg-surface border border-border-default rounded-3xl overflow-hidden shadow-sm">
                    {loading ? (
                        <div className="py-20 flex justify-center">
                            <Loader2 className="size-8 text-brand-primary animate-spin" aria-label="Loading notifications" />
                        </div>
                    ) : notifications.length === 0 && !error ? (
                        <div className="py-20 px-6 text-center text-text-secondary space-y-2">
                            <Bell className="size-10 mx-auto opacity-40" aria-hidden="true" />
                            <p className="text-sm font-medium">No notifications yet.</p>
                        </div>
                    ) : (
                        <div>
                            {groupedNotifications.map((group) => (
                                <section key={group.label} aria-label={group.label}>
                                    <h2 className="px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-text-secondary bg-bg-subtle/60 border-b border-border-default">
                                        {group.label}
                                    </h2>
                                    <div className="divide-y divide-border-default/60">
                                        {group.items.map((notif) => {
                                            const notifId = getId(notif);
                                            const isReqBusy = busyRequestIds.has(notifId);
                                            const reqOutcome = resolvedRequests[notifId];
                                            const isDeleting = deletingIds.has(notifId);
                                            const actorName = notif.actor?.username || 'Someone';

                                            return (
                                                <div
                                                    key={notifId}
                                                    onClick={() => handleNotificationClick(notif)}
                                                    role="button"
                                                    tabIndex={0}
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter' || e.key === ' ') {
                                                            e.preventDefault();
                                                            handleNotificationClick(notif);
                                                        }
                                                    }}
                                                    className={`p-4 transition-colors flex flex-col gap-3 cursor-pointer ${
                                                        !notif.is_read
                                                            ? 'bg-brand-tint/20 hover:bg-brand-tint/30'
                                                            : 'hover:bg-bg-muted/60'
                                                    }`}
                                                >
                                                    <div className="flex items-start gap-3.5">
                                                        <div className="relative shrink-0">
                                                            <UserAvatar
                                                                src={notif.actor?.avatar_url}
                                                                name={actorName}
                                                                alt={actorName}
                                                                size={44}
                                                                className="border border-border-default"
                                                            />
                                                            <span className="absolute -bottom-1 -right-1 size-6 bg-bg-surface rounded-full flex items-center justify-center shadow-sm border border-border-default">
                                                                {getIcon(notif.type)}
                                                            </span>
                                                        </div>

                                                        <div className="flex-1 min-w-0">
                                                            <p className="text-sm text-text-primary leading-snug break-words">
                                                                <span className="font-bold">@{actorName}</span>{' '}
                                                                <span className="text-text-secondary">
                                                                    {getContent(notif)}
                                                                </span>
                                                            </p>
                                                            <p className="text-[11px] font-medium text-text-tertiary mt-1">
                                                                {safeFormatDistanceToNow(notif.created_at)}
                                                            </p>
                                                        </div>

                                                        <div className="flex items-center gap-1 shrink-0">
                                                            {!notif.is_read && (
                                                                <span
                                                                    aria-label="Unread"
                                                                    className="size-2.5 rounded-full bg-brand-primary mr-1"
                                                                />
                                                            )}
                                                            <button
                                                                type="button"
                                                                disabled={isDeleting}
                                                                onClick={(e) => handleDeleteNotification(e, notif)}
                                                                aria-label="Delete notification"
                                                                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-text-tertiary hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40 dark:hover:text-red-300 transition-colors disabled:opacity-50"
                                                            >
                                                                {isDeleting ? (
                                                                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                                                                ) : (
                                                                    <Trash2 className="size-4" aria-hidden="true" />
                                                                )}
                                                            </button>
                                                        </div>
                                                    </div>

                                                    {notif.type === 'follow_request' && (
                                                        <div className="pl-14 flex items-center gap-2">
                                                            {reqOutcome ? (
                                                                <span className="text-xs font-semibold text-text-secondary">
                                                                    Request {reqOutcome}
                                                                </span>
                                                            ) : (
                                                                <>
                                                                    <button
                                                                        type="button"
                                                                        disabled={isReqBusy}
                                                                        onClick={(e) =>
                                                                            handleFollowRequestAction(e, notif, 'accept')
                                                                        }
                                                                        className="min-h-[40px] px-4 py-1.5 rounded-xl bg-brand-primary hover:bg-primary-hover text-on-brand text-xs font-bold transition-colors flex items-center gap-1.5 disabled:opacity-60"
                                                                    >
                                                                        {isReqBusy && (
                                                                            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                                                                        )}
                                                                        Accept
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        disabled={isReqBusy}
                                                                        onClick={(e) =>
                                                                            handleFollowRequestAction(e, notif, 'decline')
                                                                        }
                                                                        className="min-h-[40px] px-4 py-1.5 rounded-xl bg-bg-muted hover:bg-bg-subtle border border-border-default text-text-primary text-xs font-bold transition-colors disabled:opacity-60"
                                                                    >
                                                                        Decline
                                                                    </button>
                                                                </>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </section>
                            ))}

                            {hasMore && (
                                <div className="p-4 flex justify-center border-t border-border-default">
                                    <button
                                        type="button"
                                        disabled={loadingMore}
                                        onClick={() => fetchNotifications(notifications.length)}
                                        className="min-h-[44px] px-6 py-2 rounded-xl bg-bg-subtle hover:bg-bg-muted border border-border-default text-text-primary text-sm font-semibold transition-colors flex items-center gap-2 disabled:opacity-60"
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

            <Dialog
                open={Boolean(selectedNotification)}
                onClose={() => setSelectedNotification(null)}
                title={selectedNotification ? `@${selectedNotification.actor?.username || 'Aura'}` : 'Notification'}
                className="max-w-sm"
            >
                {selectedNotification && (
                    <div className="text-center space-y-4">
                        <div className="mx-auto size-16 rounded-full bg-bg-muted flex items-center justify-center">
                            {getIcon(selectedNotification.type, 'size-8')}
                        </div>
                        <p className="text-sm text-text-secondary">
                            {getContent(selectedNotification)}
                        </p>
                        {getPreviewText(selectedNotification) && (
                            <div className="bg-bg-muted p-4 rounded-2xl text-sm text-text-primary italic break-words">
                                &ldquo;{getPreviewText(selectedNotification)}&rdquo;
                            </div>
                        )}
                        <button
                            type="button"
                            onClick={() => setSelectedNotification(null)}
                            className="w-full min-h-[44px] py-2.5 bg-brand-primary hover:bg-primary-hover text-on-brand font-bold rounded-xl transition-colors"
                        >
                            Close
                        </button>
                    </div>
                )}
            </Dialog>
        </>
    );
};

export default Notifications;
