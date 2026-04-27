"use client";
import React, { useState, useEffect } from 'react';
import { X, Heart, MessageCircle, Share2, Bookmark, Send, MoreHorizontal, Maximize2, ChevronLeft, ChevronRight, Volume2, VolumeX } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from '../lib/react-router-dom';
import axios from '../api/axios';
import { useAuth } from '../context/AuthContext';
import MediaRenderer from './MediaRenderer';
import { formatDistanceToNow } from 'date-fns';
import { useVideo } from '../context/VideoContext';

const PostDetailModal = ({ post, onClose, onLike, onBookmark }) => {
    const { user } = useAuth();
    const { isMuted, toggleMute, playVideo } = useVideo();
    const [comments, setComments] = useState([]);
    const [newComment, setNewComment] = useState('');
    const [loadingComments, setLoadingComments] = useState(true);
    const [isLiked, setIsLiked] = useState(post.is_liked);
    const [likesCount, setLikesCount] = useState(post.likes_count || 0);
    const [isBookmarked, setIsBookmarked] = useState(post.is_bookmarked);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [activeIndex, setActiveIndex] = useState(0);
    const navigate = useNavigate();

    const postId = post.id || post._id;
    const author = post.author || post.user || {};
    const caption = post.caption || post.content || '';
    const username = author.username || 'unknown';
    const avatarUrl = author.avatar_url || `https://ui-avatars.com/api/?name=${username}&background=random`;

    useEffect(() => {
        if (postId) {
            playVideo(postId);
        }
    }, [postId, playVideo]);

    const getVideoUrl = (url) => {
        if (!url) return '';
        return url.replace(/\.(jpg|jpeg|png|webp)$/i, '.mp4');
    };

    useEffect(() => {
        const fetchComments = async () => {
            try {
                const res = await axios.get(`/posts/${postId}/comments`);
                setComments(res.data);
            } catch (err) {
                console.error('Failed to fetch comments', err);
            } finally {
                setLoadingComments(false);
            }
        };
        fetchComments();
    }, [postId]);

    const handlePostComment = async (e) => {
        e.preventDefault();
        if (!newComment.trim()) return;

        try {
            const res = await axios.post(`/posts/${postId}/comments`, { content: newComment });
            const addedComment = {
                ...res.data,
                author: {
                    username: user.username,
                    avatar_url: user.avatar_url
                },
                created_at: new Date().toISOString()
            };
            setComments([addedComment, ...comments]);
            setNewComment('');
        } catch (err) {
            console.error('Failed to post comment', err);
        }
    };

    const handleLike = async () => {
        const nextLiked = !isLiked;
        setIsLiked(nextLiked);
        setLikesCount(prev => nextLiked ? prev + 1 : prev - 1);
        try {
            if (nextLiked) {
                await axios.post(`/posts/${postId}/likes`);
            } else {
                await axios.delete(`/posts/${postId}/likes`);
            }
            onLike?.(postId, nextLiked);
        } catch (err) {
            console.error('Like failed', err);
            setIsLiked(!nextLiked);
            setLikesCount(prev => !nextLiked ? prev + 1 : prev - 1);
        }
    };

    const handleBookmark = async () => {
        const nextBookmarked = !isBookmarked;
        setIsBookmarked(nextBookmarked);
        try {
            if (nextBookmarked) {
                await axios.post(`/posts/${postId}/bookmark`);
            } else {
                await axios.delete(`/posts/${postId}/bookmark`);
            }
            onBookmark?.(postId, nextBookmarked);
        } catch (err) {
            console.error('Bookmark failed', err);
            setIsBookmarked(!nextBookmarked);
        }
    };

    const premiumTransition = { type: "spring", stiffness: 300, damping: 30 };

    return (
        <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-bg-base/90 backdrop-blur-lg flex items-center justify-center p-4"
            onClick={onClose}
        >
            <AnimatePresence>
                {isFullscreen && (
                    <motion.div
                        initial={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.9 }}
                        className="fixed inset-0 z-[110] bg-black flex items-center justify-center"
                        onClick={(e) => { e.stopPropagation(); setIsFullscreen(false); }}
                    >
                        <button
                            className="absolute top-6 right-6 z-50 p-3 bg-white/10 hover:bg-white/20 rounded-full text-white backdrop-blur-md transition-all"
                            onClick={() => setIsFullscreen(false)}
                        >
                            <X className="size-8" />
                        </button>

                        <div className="w-full h-full p-4 md:p-12" onClick={e => e.stopPropagation()}>
                            <MediaRenderer
                                media={post.media}
                                postId={`${postId}-fs`}
                                showImmersiveIcon={false}
                                initialIndex={activeIndex}
                                onIndexChange={setActiveIndex}
                            />
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            <motion.div
                initial={{ scale: 0.9, y: 20, opacity: 0 }}
                animate={{ scale: 1, y: 0, opacity: 1 }}
                exit={{ scale: 0.9, y: 20, opacity: 0 }}
                transition={premiumTransition}
                className="bg-bg-surface w-full max-w-6xl max-h-[90vh] rounded-[2.5rem] overflow-hidden flex flex-col md:flex-row shadow-2xl relative border border-border-default/20"
                onClick={e => e.stopPropagation()}
            >
                <button onClick={onClose} className="absolute top-4 right-4 md:hidden z-20 p-2 bg-bg-base/50 rounded-full text-text-primary">
                    <X className="size-5" />
                </button>

                <div className="w-full md:w-[60%] bg-bg-base flex items-center justify-center relative">
                    <div className="max-h-[50vh] md:max-h-full w-full h-full flex items-center justify-center relative group">
                        {(!post.media || post.media.length === 0) ? (
                            <div className="w-full h-full min-h-[400px] flex items-center justify-center p-8 bg-gradient-to-br from-brand-primary via-brand-mid to-text-accent text-bg-base text-center font-bold text-2xl font-display">
                                {post.caption}
                            </div>
                        ) : (
                            <>
                                <MediaRenderer
                                    media={post.media}
                                    postId={postId}
                                    showImmersiveIcon={false}
                                    forcePause={isFullscreen}
                                    initialIndex={activeIndex}
                                    onIndexChange={setActiveIndex}
                                />
                                <button
                                    onClick={() => setIsFullscreen(true)}
                                    className="absolute bottom-4 right-4 z-20 p-3 bg-bg-base/40 backdrop-blur-md rounded-xl text-text-primary opacity-0 group-hover:opacity-100 transition-all hover:bg-bg-base/60 border border-border-default/10"
                                >
                                    <Maximize2 className="size-5" />
                                </button>
                            </>
                        )}
                    </div>
                </div>

                <div className="w-full md:w-[40%] flex flex-col flex-1 min-h-0 bg-bg-surface border-l border-border-default">
                    <div className="p-4 border-b border-border-default flex items-center justify-between sticky top-0 bg-bg-surface/80 backdrop-blur-md z-10">
                        <div className="flex items-center gap-3">
                            <img
                                src={avatarUrl}
                                className="size-10 rounded-full border border-border-default cursor-pointer"
                                alt=""
                                onClick={() => { onClose(); navigate(`/profile/${username}`); }}
                            />
                            <div onClick={() => { onClose(); navigate(`/profile/${username}`); }} className="cursor-pointer">
                                <h4 className="font-display font-bold text-text-primary text-sm hover:underline">
                                    {username}
                                </h4>
                                <p className="text-xs text-text-secondary">{author.bio?.substring(0, 30) || 'Verified Narrative'}</p>
                            </div>
                        </div>
                        <button className="text-text-tertiary hover:text-text-primary">
                            <MoreHorizontal className="size-5" />
                        </button>
                    </div>

                    <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
                        {caption && (
                            <div className="mb-6">
                                <span className="text-text-primary text-sm whitespace-pre-wrap font-body">{caption}</span>
                                <div className="text-xs text-text-tertiary mt-2">{formatDistanceToNow(new Date(post.created_at))} ago</div>
                            </div>
                        )}
                        <div className="h-px bg-border-default/20 mb-4" />
                        {loadingComments ? (
                            <div className="text-center py-10 text-text-tertiary">Loading comments...</div>
                        ) : comments.length === 0 ? (
                            <div className="text-center py-10 text-text-tertiary">No comments yet. Be the first!</div>
                        ) : (
                            <div className="flex flex-col gap-4">
                                {comments.map((comment) => (
                                    <div key={comment.id} className="flex gap-3 group">
                                        <img
                                            src={comment.author?.avatar_url || `https://ui-avatars.com/api/?name=${comment.author?.username}`}
                                            className="size-8 rounded-full"
                                            alt=""
                                        />
                                        <div className="flex-1">
                                            <div className="text-sm">
                                                <span
                                                    className="font-bold mr-2 text-text-primary hover:underline cursor-pointer font-display"
                                                    onClick={() => { onClose(); navigate(`/profile/${comment.author?.username}`); }}
                                                >
                                                    {comment.author?.username}
                                                </span>
                                                <span className="text-text-secondary font-body">{comment.content}</span>
                                            </div>
                                            <div className="flex items-center gap-3 mt-1 text-xs text-text-tertiary font-semibold">
                                                <span>{formatDistanceToNow(new Date(comment.created_at))} ago</span>
                                                <button className="hover:text-text-secondary">Reply</button>
                                                <button className="hover:text-text-secondary">Like</button>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="border-t border-border-default p-4 bg-bg-surface z-10">
                        <div className="flex justify-between items-center mb-4">
                            <div className="flex items-center gap-4">
                                <button onClick={handleLike} className={`${isLiked ? 'text-brand-primary' : 'text-text-primary hover:text-brand-primary'}`}>
                                    <Heart className={`size-6 ${isLiked ? 'fill-current' : ''}`} />
                                </button>
                                <button className="text-text-primary hover:text-text-accent">
                                    <MessageCircle className="size-6" />
                                </button>
                                <button className="text-text-primary hover:text-brand-mid">
                                    <Share2 className="size-6" />
                                </button>
                            </div>
                            <button onClick={handleBookmark} className={`${isBookmarked ? 'text-accent-gold' : 'text-text-primary hover:text-accent-gold'}`}>
                                <Bookmark className={`size-6 ${isBookmarked ? 'fill-current' : ''}`} />
                            </button>
                        </div>
                        <div className="text-sm font-bold text-text-primary mb-4 font-display">
                            {likesCount} likes
                        </div>

                        <form onSubmit={handlePostComment} className="flex gap-4 items-center">
                            <motion.div whileFocus={{ scale: 1.02 }} className="flex-1 relative group">
                                <input
                                    type="text"
                                    placeholder="Share your perspective..."
                                    className="w-full bg-bg-subtle border-2 border-transparent focus:border-border-strong rounded-2xl px-5 py-3 outline-none text-sm text-text-primary placeholder:text-text-tertiary transition-all font-body"
                                    value={newComment}
                                    onChange={(e) => setNewComment(e.target.value)}
                                />
                            </motion.div>
                            <motion.button
                                whileHover={{ scale: 1.05 }}
                                whileTap={{ scale: 0.95 }}
                                type="submit"
                                disabled={!newComment.trim()}
                                className="px-6 py-3 bg-brand-primary text-bg-base dark:text-text-primary rounded-2xl font-display font-bold text-sm disabled:opacity-30 disabled:cursor-not-allowed shadow-lg"
                            >
                                Chronos
                            </motion.button>
                        </form>
                    </div>
                </div>

                <button
                    onClick={onClose}
                    className="absolute -right-12 top-0 hidden md:flex items-center justify-center p-2 text-text-primary hover:opacity-80 transition-colors"
                >
                    <X className="size-8" />
                </button>
            </motion.div>
        </motion.div>
    );
};

export default PostDetailModal;
