"use client";
import React, { useState, useEffect } from 'react';
import { Heart, MessageCircle, UserPlus, Star, MoreHorizontal, Loader2, Check, Repeat, X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { formatDistanceToNow } from 'date-fns';
import axios from '../api/axios';
import { useNavigate } from '../lib/react-router-dom';
import PostDetailModal from '../components/PostDetailModal';
import CreateFAB from '../components/CreateFAB';

const Notifications = () => {
    const [notifications, setNotifications] = useState([]);
    const [loading, setLoading] = useState(true);
    const [unreadCount, setUnreadCount] = useState(0);
    const [selectedNotification, setSelectedNotification] = useState(null);
    const [selectedPost, setSelectedPost] = useState(null);
    const navigate = useNavigate();

    const fetchNotifications = async () => {
        try {
            const res = await axios.get('/notifications?limit=20');
            setNotifications(res.data.items);
            setUnreadCount(res.data.unread_count);
        } catch (err) {
            console.error('Failed to fetch notifications', err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchNotifications();
    }, []);

    const markAllAsRead = async () => {
        try {
            await axios.post('/notifications/read-all');
            setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
            setUnreadCount(0);
        } catch (err) {
            console.error('Failed to mark all as read', err);
        }
    };

    const handleNotificationClick = async (notif) => {
        if (!notif.is_read) {
            try {
                await axios.patch(`/notifications/${notif.id}/read`);
                setNotifications(prev => prev.map(n => n.id === notif.id ? { ...n, is_read: true } : n));
                setUnreadCount(prev => Math.max(0, prev - 1));
            } catch (err) {
                console.error('Failed to mark read', err);
            }
        }

        if (notif.type === 'follow') {
            if (notif.actor?.username) navigate(`/profile/${notif.actor.username}`);
        } else if (notif.target_id && ['like', 'comment', 'mention', 'share'].includes(notif.type)) {
            try {
                const res = await axios.get(`/posts/${notif.target_id}`);
                setSelectedPost(res.data);
            } catch (err) {
                console.error('Failed to fetch post', err);
                setSelectedNotification(notif);
            }
        } else {
            setSelectedNotification(notif);
        }
    };

    const getIcon = (type, size = "size-4") => {
        switch (type) {
            case 'like': return <Heart className={`${size} fill-red-500 text-red-500`} />;
            case 'follow': return <UserPlus className={`${size} text-brand-primary`} />;
            case 'comment': return <MessageCircle className={`${size} text-green-500`} />;
            case 'mention': return <span className={`${size === "size-4" ? "text-xs" : "text-2xl"} font-bold text-brand-primary`}>@</span>;
            case 'share': return <Repeat className={`${size} text-green-500`} />;
            default: return <Star className={`${size} text-yellow-500`} />;
        }
    };

    const getContent = (notif) => {
        switch (notif.type) {
            case 'like': return 'liked your post.';
            case 'follow': return 'started following you.';
            case 'comment': return `commented: "${notif.metadata?.preview || 'nice!'}"`;
            case 'mention': return 'mentioned you in a comment.';
            case 'share': return 'shared your post.';
            default: return 'interacted with you.';
        }
    };

    return (
        <>
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-700">
                <div className="max-w-[600px] mx-auto">
                    <div className="flex items-center justify-between mb-8">
                <div className="flex items-center gap-2">
                    <h1 className="text-2xl font-display font-black text-text-primary">Notifications</h1>
                    {unreadCount > 0 && (
                        <span className="bg-brand-primary text-white text-xs font-bold px-2 py-0.5 rounded-full">{unreadCount}</span>
                    )}
                </div>
                {unreadCount > 0 && (
                    <button
                        onClick={markAllAsRead}
                        className="text-xs font-bold text-brand-primary hover:underline flex items-center gap-1"
                    >
                        <Check className="size-3" /> Mark all as read
                    </button>
                )}
            </div>

            <div className="bg-bg-surface border border-brand-primary/10 rounded-3xl overflow-hidden shadow-sm">
                {loading ? (
                    <div className="py-20 flex justify-center"><Loader2 className="size-8 text-brand-primary animate-spin" /></div>
                ) : notifications.length === 0 ? (
                    <div className="py-20 text-center text-text-secondary">No new notifications.</div>
                ) : (
                    <div className="divide-y divide-brand-primary/5">
                        {notifications.map((notif) => (
                            <div
                                key={notif.id}
                                onClick={() => handleNotificationClick(notif)}
                                className={`p-4 transition-all flex items-center justify-between group cursor-pointer ${!notif.is_read ? 'bg-brand-primary/5' : 'hover:bg-bg-muted'
                                    }`}
                            >
                                <div className="flex items-center gap-4">
                                    <div className="relative">
                                        <img
                                            src={notif.actor.avatar_url || `https://ui-avatars.com/api/?name=${notif.actor.username}`}
                                            className="size-12 rounded-full border border-brand-primary/10 object-cover"
                                            alt=""
                                        />
                                        <div className="absolute -bottom-1 -right-1 size-6 bg-bg-surface rounded-full flex items-center justify-center shadow-sm border border-brand-primary/10">
                                            {getIcon(notif.type)}
                                        </div>
                                    </div>
                                    <div>
                                        <p className="text-sm text-text-primary">
                                            <span className="font-bold hover:underline">{notif.actor.username}</span>{' '}
                                            <span className="text-text-secondary">{getContent(notif)}</span>
                                        </p>
                                        <p className="text-[10px] font-bold text-brand-primary/60 mt-1 uppercase tracking-wider">
                                            {formatDistanceToNow(new Date(notif.created_at), { addSuffix: true })}
                                        </p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-3">
                                    {!notif.is_read && (
                                        <div className="size-2 rounded-full bg-brand-primary" />
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
                    </div>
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

            <AnimatePresence>
                {selectedNotification && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={() => setSelectedNotification(null)}
                        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
                    >
                        <motion.div
                            initial={{ scale: 0.95, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.95, opacity: 0 }}
                            onClick={(e) => e.stopPropagation()}
                            className="w-full max-w-sm bg-bg-surface rounded-3xl shadow-xl overflow-hidden border border-brand-primary/10 relative"
                        >
                            <button
                                onClick={() => setSelectedNotification(null)}
                                className="absolute top-4 right-4 p-2 rounded-full hover:bg-bg-muted transition-colors"
                            >
                                <X className="size-5 text-text-secondary" />
                            </button>

                            <div className="p-8 text-center">
                                <div className="mx-auto mb-4 size-16 rounded-full bg-bg-muted flex items-center justify-center">
                                    {getIcon(selectedNotification.type, "size-8")}
                                </div>

                                <h3 className="text-xl font-display font-bold text-text-primary mb-1">
                                    {selectedNotification.actor.username}
                                </h3>
                                <p className="text-text-secondary mb-6">
                                    {getContent(selectedNotification)}
                                </p>

                                {selectedNotification.metadata?.preview && (
                                    <div className="bg-bg-muted p-4 rounded-2xl mb-6 text-sm text-text-primary italic">
                                        "{selectedNotification.metadata.preview}"
                                    </div>
                                )}

                                <button
                                    onClick={() => setSelectedNotification(null)}
                                    className="w-full py-3 bg-brand-primary text-white font-bold rounded-xl hover:opacity-90 transition-opacity shadow-lg shadow-brand-primary/20"
                                >
                                    Close
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </>
    );
};

export default Notifications;
