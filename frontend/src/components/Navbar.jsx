"use client";
import React, { useState, useEffect } from 'react';
import { Home, Compass, Film, MessageSquare, Bell, User, PlusSquare, Search, LogOut, Menu, X, Sun, Moon, Plus, Image, Clapperboard } from 'lucide-react';
import { useNavigate, useLocation } from '../lib/react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import axios from '../api/axios';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';

const Navbar = (props) => {
    const [user, setUser] = useState(null);
    const [isHovered, setIsHovered] = useState(false);
    const [showCreateOptions, setShowCreateOptions] = useState(false);
    const [isMobile, setIsMobile] = useState(false);
    const navigate = useNavigate();
    const location = useLocation();
    const { isDarkMode, toggleTheme } = useTheme();
    const { logout } = useAuth();

    useEffect(() => {
        const fetchUser = async () => {
            try {
                const res = await axios.get('/auth/users/me');
                setUser(res.data);
            } catch (err) {
                console.error('Failed to fetch user', err);
            }
        };
        fetchUser();
    }, []);

    // Handle window resize for responsive behavior
    useEffect(() => {
        const handleResize = () => {
            setIsMobile(window.innerWidth < 1024);
        };

        handleResize(); // Set initial value on mount
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    const navItems = [
        { icon: Home, label: 'Home', path: '/' },
        { icon: Compass, label: 'Explore', path: '/explore' },
        { icon: Film, label: 'Shorts', path: '/shorts' },
        { icon: MessageSquare, label: 'Messages', path: '/messages' },
        { icon: Bell, label: 'Notifications', path: '/notifications' },
        { icon: User, label: 'Profile', path: `/profile/${user?.username || ''}` },
    ];

    const handleLogout = () => {
        logout();
        navigate('/login');
    };

    return (
        <motion.nav
            onMouseEnter={() => !isMobile && setIsHovered(true)}
            onMouseLeave={() => { if (!isMobile) { setIsHovered(false); setShowCreateOptions(false); } }}
            initial={false}
            animate={{
                width: isMobile ? 280 : (isHovered ? 260 : 88),
                x: isMobile ? (props.isOpen ? 0 : '-100%') : 0
            }}
            transition={{ type: 'spring', damping: 20, stiffness: 150 }}
            className={`fixed left-0 top-0 h-full bg-bg-surface border-r border-border-default flex flex-col p-4 z-[100] overflow-hidden shadow-2xl lg:shadow-none`}
        >
            <div className="mb-6 px-2 flex items-center justify-between h-10">
                <AnimatePresence mode="wait">
                    {(isHovered || isMobile) ? (
                        <motion.h1
                            key="logo-full"
                            initial={{ opacity: 0, x: -10 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: -10 }}
                            className="text-2xl font-display font-black bg-gradient-to-r from-brand-primary to-brand-mid bg-clip-text text-transparent px-2"
                        >
                            AURA
                        </motion.h1>
                    ) : (
                        <motion.div
                            key="logo-small"
                            initial={{ opacity: 0, rotate: -90 }}
                            animate={{ opacity: 1, rotate: 0 }}
                            exit={{ opacity: 0, rotate: 90 }}
                            className="size-12 bg-brand-primary rounded-2xl flex items-center justify-center shrink-0 shadow-lg"
                        >
                            <span className="text-bg-base dark:text-text-primary font-display font-black text-2xl">A</span>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* Mobile Close Button */}
                <button
                    onClick={props.onClose}
                    className="lg:hidden p-2 text-text-secondary hover:text-text-primary"
                >
                    <X className="size-6" />
                </button>
            </div>

            <div className="flex-1 flex flex-col gap-1 overflow-y-auto hide-scrollbar">
                {navItems.map((item) => {
                    const isActive = location.pathname === item.path;
                    return (
                        <motion.button
                            key={item.label}
                            whileHover={{ x: 5 }}
                            whileTap={{ scale: 0.95 }}
                            onClick={() => { navigate(item.path); props.onClose?.(); }}
                            className={`flex items-center gap-4 px-3 py-3.5 rounded-2xl transition-all font-body tracking-tight ${isActive
                                ? 'bg-bg-subtle text-text-primary'
                                : 'text-text-secondary hover:text-text-primary hover:bg-bg-subtle/50'
                                }`}
                        >
                            <item.icon className={`size-6 shrink-0 ${isActive ? 'fill-current' : ''}`} />
                            {(isHovered || isMobile) && (
                                <motion.span
                                    initial={{ opacity: 0, x: -10 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    className="whitespace-nowrap"
                                >
                                    {item.label}
                                </motion.span>
                            )}
                        </motion.button>
                    );
                })}

                {/* Universal Create Button */}
                <div className="relative mt-2 px-1">
                    <motion.button
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => setShowCreateOptions(!showCreateOptions)}
                        className="w-full h-12 bg-brand-primary hover:bg-brand-mid text-bg-base dark:text-text-primary rounded-2xl shadow-xl flex items-center justify-center gap-4 transition-all"
                    >
                        <PlusSquare className="size-6 shrink-0" />
                        {(isHovered || isMobile) && (
                            <motion.span
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                className="font-bold whitespace-nowrap"
                            >
                                Create
                            </motion.span>
                        )}
                    </motion.button>

                    <AnimatePresence>
                        {showCreateOptions && (
                            <motion.div
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: 'auto' }}
                                exit={{ opacity: 0, height: 0 }}
                                transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                                className="relative mt-2 w-full bg-bg-subtle/30 rounded-2xl overflow-hidden p-1"
                            >
                                <button
                                    onClick={() => { navigate('/create/post'); setShowCreateOptions(false); props.onClose?.(); }}
                                    className="w-full flex items-center gap-3 px-3 py-3 hover:bg-bg-subtle rounded-xl transition-all text-sm font-bold text-text-primary"
                                >
                                    <div className="size-8 rounded-lg bg-bg-muted flex items-center justify-center text-brand-primary shrink-0">
                                        <Plus className="size-4" />
                                    </div>
                                    {(isHovered || isMobile) && <span className="truncate">Chronicle Post</span>}
                                </button>
                                <button
                                    onClick={() => { navigate('/create/story'); setShowCreateOptions(false); props.onClose?.(); }}
                                    className="w-full flex items-center gap-3 px-3 py-3 hover:bg-bg-subtle rounded-xl transition-all text-sm font-bold text-text-primary"
                                >
                                    <div className="size-8 rounded-lg bg-bg-muted flex items-center justify-center text-brand-mid shrink-0">
                                        <Film className="size-4" />
                                    </div>
                                    {(isHovered || isMobile) && <span className="truncate">Share Story</span>}
                                </button>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </div>

            <div className="mt-auto flex flex-col gap-2 pt-4 border-t border-border-default">
                {/* Theme Toggle */}
                <button
                    onClick={toggleTheme}
                    className="flex items-center gap-4 px-3 py-2.5 rounded-xl text-text-secondary hover:text-text-primary hover:bg-bg-subtle transition-all font-medium"
                >
                    <div className="size-6 flex items-center justify-center shrink-0">
                        {isDarkMode ? <Sun className="size-6" /> : <Moon className="size-6" />}
                    </div>
                    {(isHovered || isMobile) && (
                        <motion.span
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            className="whitespace-nowrap"
                        >
                            {isDarkMode ? 'Light Mode' : 'Dark Mode'}
                        </motion.span>
                    )}
                </button>

                <button
                    onClick={handleLogout}
                    className="flex items-center gap-4 px-3 py-2.5 rounded-xl text-text-accent hover:bg-bg-subtle transition-all font-medium"
                >
                    <LogOut className="size-6 shrink-0" />
                    {(isHovered || isMobile) && (
                        <motion.span
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            className="whitespace-nowrap"
                        >
                            Logout
                        </motion.span>
                    )}
                </button>
            </div>

            {/* Profile Summary at Bottom */}
            {user && (
                <div
                    className="mt-3 flex items-center gap-3 p-2 cursor-pointer hover:bg-bg-subtle rounded-xl transition-all h-14 overflow-hidden"
                    onClick={() => { navigate(`/profile/${user.username}`); props.onClose?.(); }}
                >
                    <div className="size-10 rounded-full overflow-hidden border border-border-default shrink-0">
                        <img src={user.avatar_url || `https://ui-avatars.com/api/?name=${user.username}`} alt={user.username} className="w-full h-full object-cover" />
                    </div>
                    {(isHovered || isMobile) && (
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            className="flex-1 min-w-0"
                        >
                            <p className="text-sm font-bold text-text-primary truncate">{user.username}</p>
                            <p className="text-xs text-text-secondary truncate">View profile</p>
                        </motion.div>
                    )}
                </div>
            )}
        </motion.nav>
    );
};

export default Navbar;
