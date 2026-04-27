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

    // Magnetic effect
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

    const confirmDelete = async () => {
        try {
            await axios.delete(`/posts/${post.id || post._id}`);
            setShowDeleteModal(false);
            onDelete?.(post.id || post._id);
        } catch (err) {
            console.error('Delete failed', err);
        }
    };

    const premiumTransition = { type: "spring", stiffness: 300, damping: 20 };

    return (
        <motion.article
            style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
            className={`relative group transition-all duration-500 mb-8 sm:mb-12 ${isLongForm ? 'max-w-2xl mx-auto' : 'max-w-xl mx-auto'}`}
        >
            <div className="absolute -inset-4 bg-bg-surface/60 dark:bg-bg-surface/20 backdrop-blur-sm rounded-[2rem] -z-10 opacity-0 group-hover:opacity-100 transition-opacity duration-700 border border-border-default/20" />

            <div className="relative flex flex-col gap-4">
                <div className="flex items-center gap-4 px-2">
                    <motion.div
                        whileHover={{ scale: 1.1, rotate: 5 }}
                        className="size-12 rounded-full border-2 border-accent-gold/20 overflow-hidden cursor-pointer shadow-xl"
                        onClick={() => navigate?.(`/profile/${author.username}`)}
                    >
                        <img src={authorAvatar} alt={author.username} className="w-full h-full object-cover" />
                    </motion.div>
                    <div className="flex-1">
                        <h4 className="font-display text-lg tracking-tight text-text-primary cursor-pointer hover:text-text-accent transition-colors"
                            onClick={() => navigate?.(`/profile/${author.username}`)}>
                            {authorName}
                        </h4>
                        <p className="font-body text-xs uppercase tracking-widest text-text-secondary">
                            @{author.username} • {getTimeAgo(post.created_at)}
                        </p>
                    </div>
                    {isOwner ? (
                        <motion.button whileTap={{ scale: 0.9 }} onClick={() => setShowDeleteModal(true)} className="p-2 text-text-accent hover:opacity-80">
                            <Trash2 className="size-5" />
                        </motion.button>
                    ) : (
                        <button className="p-2 text-text-tertiary">
                            <MoreHorizontal className="size-5" />
                        </button>
                    )}
                </div>

                <div className={`px-2 ${isLongForm ? 'mt-2' : ''}`}>
                    <div className={`font-body leading-relaxed text-text-primary
                        ${isLongForm ? 'text-lg first-letter:text-5xl first-letter:font-display first-letter:mr-3 first-letter:float-left first-letter:text-brand-primary' : 'text-xl font-light italic'}
                    `}>
                        {formatCaptionWithHashtags(content).map((part) => (
                            part.type === 'text' ? part.text :
                                <span key={part.key} className="text-text-accent font-bold cursor-pointer hover:underline">
                                    {part.text}
                                </span>
                        ))}
                    </div>
                    {post.location && (
                        <div className="flex items-center gap-1 text-xs font-bold text-text-accent mt-4 uppercase tracking-tighter">
                            <MapPin className="size-3" />
                            <span>{post.location.name}</span>
                        </div>
                    )}
                </div>

                {post.media && post.media.length > 0 && (
                    <motion.div
                        whileHover={{ scale: 1.01 }}
                        transition={premiumTransition}
                        className="relative rounded-[2rem] overflow-hidden shadow-2xl border border-border-default/20"
                    >
                        <MediaRenderer
                            media={post.media}
                            postId={post.id || post._id}
                            onDoubleTap={handleDoubleTap}
                            onClick={() => onMediaClick?.(post)}
                        />
                        <AnimatePresence>
                            {showHeartPop && (
                                <motion.div
                                    initial={{ scale: 0, opacity: 0 }}
                                    animate={{ scale: 1, opacity: 1 }}
                                    exit={{ scale: 1.5, opacity: 0 }}
                                    className="absolute inset-0 flex items-center justify-center pointer-events-none z-30"
                                >
                                    <Heart className="text-white fill-brand-primary size-32 drop-shadow-2xl" />
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </motion.div>
                )}

                <div className="flex items-center justify-between px-2 pt-2 border-t border-border-default/10">
                    <div className="flex items-center gap-6">
                        <motion.button
                            whileTap={{ scale: 0.8 }}
                            onClick={handleLike}
                            className={`flex items-center gap-2 group/btn ${isLiked ? 'text-brand-primary' : 'text-text-secondary hover:text-text-accent'}`}
                        >
                            <div className="relative">
                                <Heart className={`size-6 transition-colors ${isLiked ? 'fill-current' : ''}`} />
                            </div>
                            <span className="text-sm font-bold font-body">{likesCount}</span>
                        </motion.button>

                        <motion.button
                            whileTap={{ scale: 0.8 }}
                            onClick={() => onComment?.(post.id || post._id)}
                            className="flex items-center gap-2 text-text-secondary hover:text-text-accent transition-colors"
                        >
                            <MessageCircle className="size-6" />
                            <span className="text-sm font-bold font-body">{post.comments_count || 0}</span>
                        </motion.button>

                        <motion.button
                            whileTap={{ scale: 0.8 }}
                            onClick={handleShare}
                            className="flex items-center gap-2 text-text-secondary hover:text-text-accent transition-colors"
                        >
                            <Repeat className="size-6" />
                            <span className="text-sm font-bold font-body">{post.share_count || 0}</span>
                        </motion.button>
                    </div>

                    <motion.button
                        whileTap={{ scale: 0.8 }}
                        onClick={handleBookmark}
                        className={`${isBookmarked ? 'text-accent-gold' : 'text-text-secondary hover:text-accent-gold'} transition-colors`}
                    >
                        <Bookmark className={`size-6 ${isBookmarked ? 'fill-current' : ''}`} />
                    </motion.button>
                </div>
            </div>

            <AnimatePresence>
                {showDeleteModal && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[100] flex items-center justify-center bg-bg-base/80 backdrop-blur-md p-4"
                        onClick={() => setShowDeleteModal(false)}
                    >
                        <motion.div
                            initial={{ scale: 0.9, y: 20 }}
                            animate={{ scale: 1, y: 0 }}
                            exit={{ scale: 0.9, y: 20 }}
                            transition={premiumTransition}
                            onClick={(e) => e.stopPropagation()}
                            className="bg-bg-surface w-full max-w-sm rounded-[2rem] shadow-2xl overflow-hidden border border-border-default/20 p-8 text-center"
                        >
                            <div className="mx-auto size-16 bg-bg-subtle rounded-full flex items-center justify-center mb-6">
                                <Trash2 className="size-8 text-text-accent" />
                            </div>
                            <h3 className="font-display text-2xl text-text-primary mb-3">Remove this Story?</h3>
                            <p className="font-body text-text-secondary mb-8">
                                This narrative will be lost to the winds of time. Are you certain?
                            </p>
                            <div className="flex flex-col gap-3">
                                <button
                                    onClick={confirmDelete}
                                    className="w-full py-4 rounded-2xl bg-brand-primary hover:bg-brand-mid text-bg-base dark:text-text-primary font-bold transition-all shadow-lg"
                                >
                                    Confirm Deletion
                                </button>
                                <button
                                    onClick={() => setShowDeleteModal(false)}
                                    className="w-full py-4 rounded-2xl text-text-primary font-bold hover:bg-bg-subtle transition-all"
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
