"use client";
import React, { useState, useCallback } from 'react';
import useInfiniteScroll from '../hooks/useInfiniteScroll';
import axios from '../api/axios';
import PostCard from '../components/PostCard';
import StoryTray from '../components/StoryTray';
import StoryViewer from '../components/StoryViewer';
import SuggestedUsers from '../components/SuggestedUsers';
import TrendingHashtags from '../components/TrendingHashtags';
import CreateFAB from '../components/CreateFAB';
import Skeleton from '../components/Skeleton';
import { useAuth } from '../context/AuthContext';
import { Link } from '../lib/react-router-dom';
import { Loader2 } from 'lucide-react';
import PostDetailModal from '../components/PostDetailModal';
import { AnimatePresence, motion } from 'framer-motion';

const Timeline = () => {
    const [activeStoryGroups, setActiveStoryGroups] = useState(null);
    const [initialStoryIndex, setInitialStoryIndex] = useState(0);
    const [selectedPost, setSelectedPost] = useState(null);
    const { user } = useAuth();

    const fetchTimelinePosts = useCallback(async (offset, limit) => {
        const res = await axios.get(`/feed/timeline?limit=${limit}&offset=${offset}`);
        return res.data;
    }, []);

    const {
        items: posts,
        loading,
        hasMore,
        lastElementRef,
        setItems: setPosts // Expose setter if needed for optimistic updates (like delete)
    } = useInfiniteScroll(fetchTimelinePosts, { limit: 10 });

    const handleStoryClick = async (groups, index) => {
        setActiveStoryGroups(groups);
        setInitialStoryIndex(index);
    };

    if (loading && posts.length === 0) {
        return (
            <div className="max-w-[1100px] mx-auto px-4 py-8 flex gap-8">
                <div className="flex-1 max-w-[650px] space-y-12">
                    <div className="h-10 w-48 bg-rose-200/20 rounded-full mb-8" />
                    {[1, 2, 3].map(i => (
                        <div key={i} className="space-y-4">
                            <div className="flex items-center gap-4">
                                <Skeleton variant="circle" className="size-12" />
                                <div className="space-y-2">
                                    <Skeleton variant="text" className="w-32" />
                                    <Skeleton variant="text" className="w-24" />
                                </div>
                            </div>
                            <Skeleton variant="rect" className="h-[400px] w-full" />
                        </div>
                    ))}
                </div>
            </div>
        );
    }

    const containerVariants = {
        hidden: { opacity: 0 },
        visible: {
            opacity: 1,
            transition: {
                staggerChildren: 0.15,
                delayChildren: 0.2,
                ease: [0.16, 1, 0.3, 1]
            }
        }
    };

    const itemVariants = {
        hidden: { opacity: 0, y: 30 },
        visible: {
            opacity: 1,
            y: 0,
            transition: {
                duration: 0.8,
                ease: [0.16, 1, 0.3, 1]
            }
        }
    };

    return (
        <>
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-700">
                <div className="max-w-[1100px] mx-auto px-4 py-8 flex gap-8">
                    <div className="flex-1 max-w-[650px] space-y-12">
                        {/* Feed Toggle */}
                        <div className="flex bg-bg-muted p-1.5 rounded-2xl mb-8 border border-brand-primary/10">
                            <Link
                                to="/"
                                className="flex-1 py-2 text-sm font-bold text-text-secondary hover:text-brand-primary transition-all text-center font-display tracking-tight"
                            >
                                For You
                            </Link>
                            <button
                                className="flex-1 py-2 text-sm font-bold bg-bg-surface shadow-xl rounded-xl transition-all text-brand-primary font-display tracking-tight"
                            >
                                Following
                            </button>
                        </div>

                        <motion.div
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                        >
                            <StoryTray onStoryClick={handleStoryClick} />
                        </motion.div>

                        <div className="flex justify-between items-center mb-4">
                            <h2 className="text-3xl font-display text-text-primary tracking-tight">Your Narrative</h2>
                            <span className="text-xs font-body font-bold uppercase tracking-widest text-brand-primary">Chronicle</span>
                        </div>

                        <motion.div
                            variants={containerVariants}
                            initial="hidden"
                            animate="visible"
                            className="flex flex-col gap-12"
                        >
                            {posts.map((post, index) => {
                                const content = (
                                    <motion.div variants={itemVariants}>
                                        <PostCard
                                            post={post}
                                            onComment={() => setSelectedPost(post)}
                                            onMediaClick={setSelectedPost}
                                        />
                                    </motion.div>
                                );

                                if (posts.length === index + 1) {
                                    return (
                                        <div ref={lastElementRef} key={post.id || post._id}>
                                            {content}
                                        </div>
                                    );
                                } else {
                                    return (
                                        <React.Fragment key={post.id || post._id}>
                                            {content}
                                        </React.Fragment>
                                    );
                                }
                            })}
                        </motion.div>

                        {loading && (
                            <div className="py-4 flex justify-center">
                                <Loader2 className="size-6 text-primary animate-spin" />
                            </div>
                        )}

                        {posts.length === 0 && !loading && (
                            <div className="text-center py-20 text-text-secondary bg-bg-subtle dark:bg-white/5 rounded-3xl">
                                <p className="font-bold mb-2">Your timeline is empty!</p>
                                <p className="text-sm">Follow people to see their posts here.</p>
                                <Link to="/explore" className="inline-block mt-4 px-6 py-2 bg-primary text-white rounded-xl font-bold hover:bg-primary-hover transition-colors">
                                    Find People
                                </Link>
                            </div>
                        )}
                    </div>

                    {/* Sidebar */}
                    <aside className="hidden lg:block w-[320px] space-y-10 sticky top-24 h-fit">
                        {/* User Info */}
                        <div className="flex items-center gap-3 px-2">
                            <img
                                src={user?.avatar_url || user?.profile_image || `https://ui-avatars.com/api/?name=${user?.username}`}
                                className="size-12 rounded-full border-2 border-brand-primary/20 p-0.5 object-cover"
                                alt=""
                            />
                            <div className="flex-1 min-w-0">
                                <p className="font-black text-sm text-text-primary truncate">{user?.first_name} {user?.last_name}</p>
                                <p className="text-xs text-text-secondary truncate">@{user?.username}</p>
                            </div>
                            <Link to="/profile" className="text-xs font-bold text-brand-primary hover:opacity-80 transition-opacity">Profile</Link>
                        </div>

                        {/* Friend of Friends Suggestions (Simulated via regular suggestions but with different header) */}
                        <div>
                            <div className="flex justify-between items-center px-1 mb-4">
                                <span className="text-sm font-bold text-text-secondary">Friends of Friends</span>
                            </div>
                            <SuggestedUsers />
                        </div>

                        <TrendingHashtags />

                        <div className="px-2 pt-4 border-t border-border-default dark:border-white/5">
                            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-text-secondary/60">
                                {['About', 'Help', 'Press', 'API', 'Privacy', 'Terms'].map(link => (
                                    <a key={link} href="#" className="hover:underline">{link}</a>
                                ))}
                            </div>
                            <p className="text-[11px] text-text-secondary/60 mt-6 uppercase font-black">© 2025 WETALK FROM PIXSELLS</p>
                        </div>
                    </aside>
                </div>
            </div>

            <CreateFAB />

            {activeStoryGroups && (
                <StoryViewer
                    storyGroups={activeStoryGroups}
                    initialGroupIndex={initialStoryIndex}
                    onClose={() => setActiveStoryGroups(null)}
                />
            )}

            <AnimatePresence>
                {selectedPost && (
                    <PostDetailModal
                        post={selectedPost}
                        onClose={() => setSelectedPost(null)}
                    />
                )}
            </AnimatePresence>
        </>
    );
};

export default Timeline;
