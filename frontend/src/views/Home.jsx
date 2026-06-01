"use client";
import React, { useState, useEffect, useCallback } from 'react';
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

const Home = () => {
    const [posts, setPosts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [offset, setOffset] = useState(0);
    const [hasMore, setHasMore] = useState(true);
    const [activeStoryGroups, setActiveStoryGroups] = useState(null);
    const [initialStoryIndex, setInitialStoryIndex] = useState(0);
    const [selectedPost, setSelectedPost] = useState(null);
    const { user } = useAuth();

    const fetchPosts = useCallback(async (isInitial = false) => {
        try {
            const currentOffset = isInitial ? 0 : offset;
            const res = await axios.get(`/posts/?limit=10&offset=${currentOffset}`);
            const fetchedPosts = res.data;

            // Filter out posts that have media but no view_link/url (still processing)
            const validPosts = fetchedPosts.filter(post => {
                if (!post.media || post.media.length === 0) return true;
                return post.media.every(m => m.url || m.view_link);
            });

            if (isInitial) {
                setPosts(validPosts);
            } else {
                setPosts(prev => {
                    const existingIds = new Set(prev.map(p => p.id));
                    const uniqueNewPosts = validPosts.filter(p => !existingIds.has(p.id));
                    return [...prev, ...uniqueNewPosts];
                });
            }

            setHasMore(fetchedPosts.length === 10);
            setOffset(currentOffset + fetchedPosts.length);
        } catch (err) {
            console.error('Failed to fetch posts', err);
        } finally {
            setLoading(false);
        }
    }, [offset]);

    useEffect(() => {
        fetchPosts(true);
    }, [fetchPosts]);

    const handleStoryClick = async (groups, index) => {
        // Filter out stories that don't have a valid media URL yet (e.g., processing videos)
        const sanitizedGroups = groups.map(group => ({
            ...group,
            stories: group.stories.filter(story =>
                (story.media && (story.media.view_link || story.media.url)) || story.media_url
            )
        })).filter(group => group.stories.length > 0);

        const clickedGroup = groups[index];
        const newIndex = sanitizedGroups.findIndex(g =>
            (g.user?.id || g.user?._id) === (clickedGroup?.user?.id || clickedGroup?.user?._id)
        );

        if (newIndex !== -1) {
            setActiveStoryGroups(sanitizedGroups);
            setInitialStoryIndex(newIndex);
        }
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
                        <div className="flex bg-bg-muted p-1.5 rounded-2xl mb-8 border border-border-default">
                            <button aria-label="For You Feed"
                                className="flex-1 py-2 text-sm font-bold bg-bg-surface shadow-xl rounded-xl transition-all text-brand-primary font-display tracking-tight"
                            >
                                For You
                            </button>
                            <Link
                                to="/timeline"
                                className="flex-1 py-2 text-sm font-bold text-text-tertiary hover:text-brand-mid transition-all text-center font-display tracking-tight"
                            >
                                Following
                            </Link>
                        </div>

                        <motion.div
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                        >
                            <StoryTray onStoryClick={handleStoryClick} />
                        </motion.div>

                        <motion.div
                            variants={containerVariants}
                            initial="hidden"
                            animate="visible"
                            className="flex flex-col gap-12"
                        >
                            {posts.map((post, index) => (
                                <motion.div key={post.id || post._id || `post-${index}`} variants={itemVariants}>
                                    <PostCard
                                        post={post}
                                        onComment={() => setSelectedPost(post)}
                                        onMediaClick={setSelectedPost}
                                    />
                                </motion.div>
                            ))}
                        </motion.div>

                        {hasMore && (
                            <div className="py-10 flex justify-center">
                                <button aria-label="For You Feed"
                                    onClick={() => fetchPosts()}
                                    className="px-6 py-2 bg-white dark:bg-surface-dark border border-border-default dark:border-border-dark rounded-xl font-bold hover:bg-bg-muted dark:hover:bg-white/5 transition-all"
                                >
                                    Load More
                                </button>
                            </div>
                        )}

                        {posts.length === 0 && !loading && (
                            <div className="text-center py-20 text-text-secondary">
                                No posts yet. Follow people to see their posts!
                            </div>
                        )}
                    </div>

                    {/* Sidebar */}
                    <aside className="hidden lg:block w-[320px] space-y-10 sticky top-24 h-fit">
                        {/* User Info */}
                        <div className="flex items-center gap-3 px-2">
                            <img
                                src={user?.avatar_url || user?.profile_image || `https://ui-avatars.com/api/?name=${user?.username}`}
                                className="size-12 rounded-full border-2 border-primary/20 p-0.5 object-cover"
                                alt={`${user?.username || "User"} profile picture`}
                            />
                            <div className="flex-1 min-w-0">
                                <p className="font-black text-sm dark:text-white truncate">{user?.first_name} {user?.last_name}</p>
                                <p className="text-xs text-text-secondary truncate">@{user?.username}</p>
                            </div>
                            <Link to="/profile" className="text-xs font-bold text-primary hover:text-indigo-400">Profile</Link>
                        </div>

                        <SuggestedUsers />
                        <TrendingHashtags />

                        <div className="px-2 pt-4 border-t border-slate-100 dark:border-white/5">
                            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-text-secondary/60">
                                {['About', 'Help', 'Press', 'API', 'Privacy', 'Terms'].map(link => (
                                    <a key={link} href="#" className="hover:underline">{link}</a>
                                ))}
                            </div>
                            <p className="text-[11px] text-text-secondary/60 mt-6 uppercase font-black">© 2025 AURA FROM DARE</p>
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

export default Home;
