"use client";
import React, { useState } from 'react';
import { Heart, MessageCircle, Repeat, Bookmark, MoreHorizontal, MapPin, Trash2 } from 'lucide-react';
import { useNavigate } from '../lib/react-router-dom';
import MediaRenderer from './MediaRenderer';
import { getTimeAgo, formatCaptionWithHashtags } from '../utils/formatters';
import axios from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { motion, AnimatePresence, useSpring, useMotionValue, useTransform } from 'framer-motion';

const PostCard = ({ post, onLike, onComment, onShare, onBookmark, onDelete, onMediaClick }) => {
    const navigate = useNavigate();
    const { user } = useAuth();
    const [isLiked, setIsLiked] = useState(post.is_liked);
    const [likesCount, setLikesCount] = useState(post.likes_count || 0);
    const [showHeartPop, setShowHeartPop] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [isBookmarked, setIsBookmarked] = useState(post.is_bookmarked);

    const author = post.author || {};
    const authorName = `${author.first_name || ''} ${author.last_name || ''}`.trim() || author.username || 'Unknown';
    const authorAvatar = author.avatar_url || `https://ui-avatars.com/api/?name=${author.username || 'user'}&background=random`;

    const isOwner = user && (post.owner_id === (user.id || user._id));
    const content = post.caption || post.content || "";
    const isLongForm = content.length > 280;

    // Magnetic effect for the whole card or specific elements
    const x = useMotionValue(0);
    const y = useMotionValue(0);
    const mouseXSpring = useSpring(x);
    const mouseYSpring = useSpring(y);
    const rotateX = useTransform(mouseYSpring, [-100, 100], [5, -5]);
    const rotateY = useTransform(mouseXSpring, [-100, 100], [-5, 5]);

    const handleMouseMove = (e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const width = rect.width;
        const height = rect.height;
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;
        const xPct = (mouseX / width - 0.5) * 100;
        const yPct = (mouseY / height - 0.5) * 100;
        x.set(xPct);
        y.set(yPct);
    };

    const handleMouseLeave = () => {
        x.set(0);
        y.set(0);
    };

    const handleLike = async () => {
        const nextIsLiked = !isLiked;
        setIsLiked(nextIsLiked);
        setLikesCount(prev => nextIsLiked ? prev + 1 : prev - 1);

        try {
            if (nextIsLiked) {
                await axios.post(`/posts/${post.id || post._id}/likes`);
            } else {
                await axios.delete(`/posts/${post.id || post._id}/likes`);
            }
            onLike?.(post.id, nextIsLiked);
        } catch (err) {
            console.error('Like failed', err);
            setIsLiked(!nextIsLiked);
            setLikesCount(prev => !nextIsLiked ? prev + 1 : prev - 1);
        }
    };

    const handleBookmark = async () => {
        const nextIsBookmarked = !isBookmarked;
        setIsBookmarked(nextIsBookmarked);

        try {
            if (nextIsBookmarked) {
                await axios.post(`/posts/${post.id || post._id}/bookmark`);
            } else {
                await axios.delete(`/posts/${post.id || post._id}/bookmark`);
            }
            onBookmark?.(post.id, nextIsBookmarked);
        } catch (err) {
            console.error('Bookmark failed', err);
            setIsBookmarked(!nextIsBookmarked);
        }
    };

    const handleShare = async () => {
        if (!window.confirm("Repost this narrative to your chronicle?")) return;
        try {
            const res = await axios.post(`/posts/${post.id || post._id}/share`, {});
            if (res.status === 201) {
                onShare?.(post.id);
            }
        } catch (err) {
            console.error('Share failed', err);
        }
    };

    const handleDoubleTap = () => {
        if (!isLiked) {
            handleLike();
        }
        setShowHeartPop(true);
        setTimeout(() => setShowHeartPop(false), 800);
    };

    const premiumTransition = { type: "spring", stiffness: 300, damping: 20 };

    return (
        <motion.article
            style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
            className={`relative group transition-all duration-500 mb-8 sm:mb-12
                ${isLongForm ? 'max-w-2xl mx-auto' : 'max-w-xl mx-auto'}
            `}
        >
            {/* Magazine Background: Seamless & Refined */}
            <div className="absolute -inset-4 bg-white/40 dark:bg-prussian-500/20 backdrop-blur-sm rounded-[2rem] -z-10 opacity-0 group-hover:opacity-100 transition-opacity duration-700 border border-gold-500/10" />

            <div className="relative flex flex-col gap-4">
                {/* Header: Editorial Style */}
                <div className="flex items-center gap-4 px-2">
                    <motion.div
                        whileHover={{ scale: 1.1, rotate: 5 }}
                        className="size-12 rounded-full border-2 border-gold-500/20 overflow-hidden cursor-pointer shadow-xl"
                        onClick={() => navigate?.(`/profile/${author.username}`)}
                    >
                        <img src={authorAvatar} alt={author.username} className="w-full h-full object-cover" />
                    </motion.div>
                    <div className="flex-1">
                        <h4 className="font-display text-lg tracking-tight text-prussian dark:text-gold-500 cursor-pointer hover:text-rose-500 transition-colors"
                            onClick={() => navigate?.(`/profile/${author.username}`)}>
                            {authorName}
                        </h4>
                        <p className="font-body text-xs uppercase tracking-widest text-text-secondary">
                            @{author.username} • {getTimeAgo(post.created_at)}
                        </p>
                    </div>
                    {isOwner ? (
                        <motion.button whileTap={{ scale: 0.9 }} onClick={() => setShowDeleteModal(true)} className="p-2 text-rose-400 hover:text-rose-600">
                            <Trash2 className="size-5" />
                        </motion.button>
                    ) : (
                        <button className="p-2 text-prussian-300 dark:text-rose-900/40">
                            <MoreHorizontal className="size-5" />
                        </button>
                    )}
                </div>

                {/* Content: Magazine Typography */}
                <div className={`px-2 ${isLongForm ? 'mt-2' : ''}`}>
                    <div className={`font-body leading-relaxed text-prussian dark:text-rose-900/90
                        ${isLongForm ? 'text-lg first-letter:text-5xl first-letter:font-display first-letter:mr-3 first-letter:float-left first-letter:text-gold-500' : 'text-xl font-light italic'}
                    `}>
                        {formatCaptionWithHashtags(content).map((part) => (
                            part.type === 'text' ? part.text :
                                <span key={part.key} className="text-bronze font-bold cursor-pointer hover:underline">
                                    {part.text}
                                </span>
                        ))}
                    </div>
                    {post.location && (
                        <div className="flex items-center gap-1 text-xs font-bold text-gold-600 mt-4 uppercase tracking-tighter">
                            <MapPin className="size-3" />
                            <span>{post.location.name}</span>
                        </div>
                    )}
                </div>

                {/* Media: Centered / Art-Gallery Style */}
                {post.media && post.media.length > 0 && (
                    <motion.div
                        whileHover={{ scale: 1.01 }}
                        transition={premiumTransition}
                        className="relative rounded-[2rem] overflow-hidden shadow-2xl border border-white/20 dark:border-prussian-400/30"
                    >
                        <MediaRenderer
                            media={post.media}
                            postId={post.id || post._id}
                            onDoubleTap={handleDoubleTap}
                            onClick={() => onMediaClick?.(post)}
                        />
                        {/* Heart Pop */}
                        <AnimatePresence>
                            {showHeartPop && (
                                <motion.div
                                    initial={{ scale: 0, opacity: 0 }}
                                    animate={{ scale: 1, opacity: 1 }}
                                    exit={{ scale: 1.5, opacity: 0 }}
                                    className="absolute inset-0 flex items-center justify-center pointer-events-none z-30"
                                >
                                    <Heart className="text-white fill-rose-500 size-32 drop-shadow-[0_0_20px_rgba(255,255,255,0.8)]" />
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </motion.div>
                )}

                {/* Interactions: Tactile & Gold */}
                <div className="flex items-center justify-between px-2 pt-2 border-t border-gold-500/10">
                    <div className="flex items-center gap-6">
                        <motion.button
                            whileTap={{ scale: 0.8 }}
                            onClick={handleLike}
                            className={`flex items-center gap-2 group/btn ${isLiked ? 'text-rose-500' : 'text-prussian-300 dark:text-rose-900/60'}`}
                        >
                            <div className="relative">
                                <Heart className={`size-6 transition-colors ${isLiked ? 'fill-current' : 'group-hover/btn:text-rose-400'}`} />
                                {isLiked && (
                                    <motion.div
                                        layoutId={`like-glow-${post.id}`}
                                        className="absolute inset-0 bg-rose-500/20 blur-xl rounded-full"
                                    />
                                )}
                            </div>
                            <span className="text-sm font-bold font-body">{likesCount}</span>
                        </motion.button>

                        <motion.button
                            whileTap={{ scale: 0.8 }}
                            onClick={() => onComment?.(post.id || post._id)}
                            className="flex items-center gap-2 text-prussian-300 dark:text-rose-900/60 hover:text-bronze transition-colors"
                        >
                            <MessageCircle className="size-6" />
                            <span className="text-sm font-bold font-body">{post.comments_count || 0}</span>
                        </motion.button>

                        <motion.button
                            whileTap={{ scale: 0.8 }}
                            onClick={handleShare}
                            className="flex items-center gap-2 text-prussian-300 dark:text-rose-900/60 hover:text-gold-500 transition-colors"
                        >
                            <Repeat className="size-6" />
                            <span className="text-sm font-bold font-body">{post.share_count || 0}</span>
                        </motion.button>
                    </div>

                    <motion.button
                        whileTap={{ scale: 0.8 }}
                        onClick={handleBookmark}
                        className={`${isBookmarked ? 'text-gold-500' : 'text-prussian-300 dark:text-rose-900/60'} hover:text-gold-400 transition-colors`}
                    >
                        <Bookmark className={`size-6 ${isBookmarked ? 'fill-current' : ''}`} />
                    </motion.button>
                </div>
            </div>

            {/* Delete Modal: Premium Refinement */}
            <AnimatePresence>
                {showDeleteModal && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[100] flex items-center justify-center bg-prussian/80 backdrop-blur-md p-4"
                        onClick={() => setShowDeleteModal(false)}
                    >
                        <motion.div
                            initial={{ scale: 0.9, y: 20 }}
                            animate={{ scale: 1, y: 0 }}
                            exit={{ scale: 0.9, y: 20 }}
                            transition={premiumTransition}
                            onClick={(e) => e.stopPropagation()}
                            className="bg-white dark:bg-prussian-500 w-full max-w-sm rounded-[2rem] shadow-2xl overflow-hidden border border-gold-500/20 p-8 text-center"
                        >
                            <div className="mx-auto size-16 bg-rose-100 dark:bg-rose-900/20 rounded-full flex items-center justify-center mb-6">
                                <Trash2 className="size-8 text-rose-500" />
                            </div>
                            <h3 className="font-display text-2xl text-prussian dark:text-white mb-3">Remove this Story?</h3>
                            <p className="font-body text-text-secondary mb-8">
                                This narrative will be lost to the winds of time. Are you certain?
                            </p>
                            <div className="flex flex-col gap-3">
                                <button
                                    onClick={confirmDelete}
                                    className="w-full py-4 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white font-bold transition-all shadow-lg shadow-rose-500/30"
                                >
                                    Confirm Deletion
                                </button>
                                <button
                                    onClick={() => setShowDeleteModal(false)}
                                    className="w-full py-4 rounded-2xl text-prussian dark:text-rose-900 font-bold hover:bg-rose-50 dark:hover:bg-white/5 transition-all"
                                >
                                    Keep Narrative
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </motion.article>
    );
};

export default PostCard;
