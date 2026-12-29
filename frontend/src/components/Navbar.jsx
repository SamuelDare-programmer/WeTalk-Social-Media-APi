"use client";
import React, { useState, useEffect, useCallback } from 'react';
import {
    Home,
    Compass,
    Film,
    MessageSquare,
    Bell,
    User,
    PlusSquare,
    LogOut,
    X,
    Sun,
    Moon,
    Plus,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import axios from '../api/axios';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import UserAvatar from './UserAvatar';

const Navbar = ({ isOpen, onClose }) => {
    const [unreadNotifications, setUnreadNotifications] = useState(0);
    const [isHovered, setIsHovered] = useState(false);
    const [showCreateOptions, setShowCreateOptions] = useState(false);
    const [isMobile, setIsMobile] = useState(false);
    const router = useRouter();
    const pathname = usePathname() || '/';
    const { isDarkMode, toggleTheme } = useTheme();
    const { user, logout } = useAuth();

    const expanded = isHovered || isMobile;

    const fetchUnreadCount = useCallback(async () => {
        if (!user) {
            setUnreadNotifications(0);
            return;
        }
        try {
            const res = await axios.get('/notifications?limit=1');
            const count = Number(res.data?.unread_count ?? 0);
            setUnreadNotifications(Number.isFinite(count) ? count : 0);
        } catch {
            // Silently ignore badge refresh failures
        }
    }, [user]);

    useEffect(() => {
        fetchUnreadCount();
    }, [fetchUnreadCount, pathname]);

    useEffect(() => {
        const handleBadgeEvent = (event) => {
            if (typeof event?.detail?.unreadCount === 'number') {
                setUnreadNotifications(Math.max(0, event.detail.unreadCount));
            } else {
                fetchUnreadCount();
            }
        };
        window.addEventListener('aura:notifications-updated', handleBadgeEvent);
        return () => window.removeEventListener('aura:notifications-updated', handleBadgeEvent);
    }, [fetchUnreadCount]);

    useEffect(() => {
        const handleResize = () => {
            setIsMobile(window.innerWidth < 1024);
        };
        handleResize();
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    const navItems = [
        { icon: Home, label: 'Home', path: '/', matchPrefix: null },
        { icon: Compass, label: 'Explore', path: '/explore', matchPrefix: '/explore' },
        { icon: Film, label: 'Shorts', path: '/shorts', matchPrefix: '/shorts' },
        { icon: MessageSquare, label: 'Messages', path: '/messages', matchPrefix: '/messages' },
        {
            icon: Bell,
            label: 'Notifications',
            path: '/notifications',
            matchPrefix: '/notifications',
            badge: unreadNotifications,
        },
        {
            icon: User,
            label: 'Profile',
            path: user?.username ? `/profile/${user.username}` : '/profile',
            matchPrefix: '/profile',
        },
    ];

    const isItemActive = (item) => {
        if (!item.matchPrefix) return pathname === '/';
        return pathname === item.matchPrefix || pathname.startsWith(`${item.matchPrefix}/`);
    };

    const handleLogout = async () => {
        await logout();
        onClose?.();
        router.push('/login');
    };

    const displayName =
        [user?.first_name, user?.last_name].filter(Boolean).join(' ') ||
        user?.username ||
        'Aura User';

    return (
        <motion.nav
            aria-label="Main navigation"
            onMouseEnter={() => !isMobile && setIsHovered(true)}
            onMouseLeave={() => {
                if (!isMobile) {
                    setIsHovered(false);
                    setShowCreateOptions(false);
                }
            }}
            initial={false}
            animate={{
                width: isMobile ? 280 : isHovered ? 260 : 88,
                x: isMobile ? (isOpen ? 0 : '-100%') : 0,
            }}
            transition={{ type: 'spring', damping: 24, stiffness: 200 }}
            className="fixed left-0 top-0 h-full bg-bg-surface border-r border-border-default flex flex-col px-3 py-4 z-[100] overflow-hidden shadow-2xl lg:shadow-none"
        >
            {/* Brand Header */}
            <div
                className={`mb-6 flex items-center h-12 shrink-0 ${
                    expanded ? 'justify-between px-2' : 'justify-center px-0'
                }`}
            >
                <AnimatePresence mode="wait">
                    {expanded ? (
                        <motion.div
                            key="logo-full"
                            initial={{ opacity: 0, x: -8 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: -8 }}
                        >
                            <Link
                                href="/"
                                onClick={() => onClose?.()}
                                aria-label="Aura Home"
                                className="text-2xl font-display font-black bg-gradient-to-r from-brand-primary to-brand-mid bg-clip-text text-transparent px-1"
                            >
                                AURA
                            </Link>
                        </motion.div>
                    ) : (
                        <motion.div
                            key="logo-small"
                            initial={{ opacity: 0, scale: 0.9 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.9 }}
                        >
                            <Link
                                href="/"
                                aria-label="Aura Home"
                                className="size-11 bg-brand-primary hover:bg-primary-hover rounded-2xl flex items-center justify-center shrink-0 shadow-md transition-colors"
                            >
                                <span className="text-on-brand font-display font-black text-2xl leading-none">
                                    A
                                </span>
                            </Link>
                        </motion.div>
                    )}
                </AnimatePresence>

                <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close navigation menu"
                    className="lg:hidden inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-text-secondary hover:bg-bg-subtle hover:text-text-primary transition-colors"
                >
                    <X className="size-6" aria-hidden="true" />
                </button>
            </div>

            {/* Navigation Links */}
            <div className="flex-1 flex flex-col gap-1 overflow-y-auto overflow-x-hidden hide-scrollbar">
                {navItems.map((item) => {
                    const active = isItemActive(item);
                    const hasBadge = item.badge > 0;
                    const ariaLabel = hasBadge
                        ? `${item.label} (${item.badge > 99 ? '99+' : item.badge} unread)`
                        : item.label;

                    return (
                        <Link
                            key={item.label}
                            href={item.path}
                            onClick={() => onClose?.()}
                            aria-label={ariaLabel}
                            aria-current={active ? 'page' : undefined}
                            title={!expanded ? item.label : undefined}
                            className={`relative flex items-center min-h-[48px] rounded-2xl transition-colors font-body tracking-tight ${
                                expanded ? 'gap-4 px-3' : 'justify-center px-0'
                            } ${
                                active
                                    ? 'bg-bg-subtle text-text-primary font-semibold'
                                    : 'text-text-secondary hover:text-text-primary hover:bg-bg-subtle/60'
                            }`}
                        >
                            {active && (
                                <span
                                    aria-hidden="true"
                                    className="absolute left-0 top-1/2 -translate-y-1/2 h-6 w-1 rounded-r-full bg-brand-primary"
                                />
                            )}
                            <span className="relative inline-flex items-center justify-center shrink-0">
                                <item.icon
                                    className={`size-6 ${active ? 'text-brand-primary' : ''}`}
                                    aria-hidden="true"
                                />
                                {hasBadge && !expanded && (
                                    <span
                                        aria-hidden="true"
                                        className="absolute -top-1.5 -right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-brand-primary text-on-brand text-[10px] font-bold flex items-center justify-center leading-none"
                                    >
                                        {item.badge > 99 ? '99+' : item.badge}
                                    </span>
                                )}
                            </span>
                            {expanded && (
                                <span className="flex-1 flex items-center justify-between gap-2 whitespace-nowrap min-w-0">
                                    <span className="truncate">{item.label}</span>
                                    {hasBadge && (
                                        <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-brand-primary text-on-brand text-[11px] font-bold flex items-center justify-center leading-none shrink-0">
                                            {item.badge > 99 ? '99+' : item.badge}
                                        </span>
                                    )}
                                </span>
                            )}
                        </Link>
                    );
                })}

                {/* Universal Create Control */}
                <div className="relative mt-2">
                    <button
                        type="button"
                        onClick={() => setShowCreateOptions((prev) => !prev)}
                        aria-label="Create menu"
                        aria-expanded={showCreateOptions}
                        aria-controls="navbar-create-submenu"
                        className={`w-full min-h-[48px] bg-brand-primary hover:bg-primary-hover text-on-brand rounded-2xl shadow-md flex items-center justify-center transition-colors ${
                            expanded ? 'gap-3 px-4' : 'px-0'
                        }`}
                    >
                        <PlusSquare className="size-6 shrink-0" aria-hidden="true" />
                        {expanded && (
                            <span className="font-bold whitespace-nowrap">Create</span>
                        )}
                    </button>

                    <AnimatePresence>
                        {showCreateOptions && (
                            <motion.div
                                id="navbar-create-submenu"
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: 'auto' }}
                                exit={{ opacity: 0, height: 0 }}
                                transition={{ type: 'spring', damping: 25, stiffness: 220 }}
                                className="mt-2 w-full bg-bg-subtle/60 border border-border-default rounded-2xl overflow-hidden p-1 flex flex-col gap-1"
                            >
                                <Link
                                    href="/create/post"
                                    onClick={() => {
                                        setShowCreateOptions(false);
                                        onClose?.();
                                    }}
                                    aria-label="Create Post"
                                    className={`w-full min-h-[44px] flex items-center hover:bg-bg-muted rounded-xl transition-colors text-sm font-semibold text-text-primary ${
                                        expanded ? 'gap-3 px-2.5' : 'justify-center px-0'
                                    }`}
                                >
                                    <span className="size-8 rounded-lg bg-bg-muted flex items-center justify-center text-text-accent shrink-0">
                                        <Plus className="size-4" aria-hidden="true" />
                                    </span>
                                    {expanded && <span className="truncate">Create Post</span>}
                                </Link>
                                <Link
                                    href="/create/story"
                                    onClick={() => {
                                        setShowCreateOptions(false);
                                        onClose?.();
                                    }}
                                    aria-label="Share Story"
                                    className={`w-full min-h-[44px] flex items-center hover:bg-bg-muted rounded-xl transition-colors text-sm font-semibold text-text-primary ${
                                        expanded ? 'gap-3 px-2.5' : 'justify-center px-0'
                                    }`}
                                >
                                    <span className="size-8 rounded-lg bg-bg-muted flex items-center justify-center text-text-accent shrink-0">
                                        <Film className="size-4" aria-hidden="true" />
                                    </span>
                                    {expanded && <span className="truncate">Share Story</span>}
                                </Link>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </div>

            {/* Utility Controls */}
            <div className="mt-auto flex flex-col gap-1.5 pt-4 border-t border-border-default">
                <button
                    type="button"
                    onClick={toggleTheme}
                    aria-label={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                    title={!expanded ? (isDarkMode ? 'Light Mode' : 'Dark Mode') : undefined}
                    className={`min-h-[44px] flex items-center rounded-xl text-text-secondary hover:text-text-primary hover:bg-bg-subtle transition-colors font-medium ${
                        expanded ? 'gap-4 px-3' : 'justify-center px-0'
                    }`}
                >
                    <span className="size-6 flex items-center justify-center shrink-0">
                        {isDarkMode ? (
                            <Sun className="size-5" aria-hidden="true" />
                        ) : (
                            <Moon className="size-5" aria-hidden="true" />
                        )}
                    </span>
                    {expanded && (
                        <span className="whitespace-nowrap">
                            {isDarkMode ? 'Light Mode' : 'Dark Mode'}
                        </span>
                    )}
                </button>

                <button
                    type="button"
                    onClick={handleLogout}
                    aria-label="Log out"
                    title={!expanded ? 'Logout' : undefined}
                    className={`min-h-[44px] flex items-center rounded-xl text-text-accent hover:bg-bg-subtle transition-colors font-medium ${
                        expanded ? 'gap-4 px-3' : 'justify-center px-0'
                    }`}
                >
                    <LogOut className="size-5 shrink-0" aria-hidden="true" />
                    {expanded && <span className="whitespace-nowrap">Logout</span>}
                </button>
            </div>

            {/* Profile Summary */}
            {user && (
                <Link
                    href={`/profile/${user.username}`}
                    onClick={() => onClose?.()}
                    aria-label={`View profile for ${user.username}`}
                    className={`mt-3 flex items-center min-h-[52px] rounded-xl hover:bg-bg-subtle transition-colors overflow-hidden ${
                        expanded ? 'gap-3 px-2 py-1.5' : 'justify-center p-1'
                    }`}
                >
                    <UserAvatar
                        src={user.avatar_url}
                        name={displayName}
                        alt={user.username}
                        size="md"
                        className="border border-border-default"
                    />
                    {expanded && (
                        <span className="flex-1 min-w-0 block">
                            <span className="block text-sm font-bold text-text-primary truncate">
                                @{user.username}
                            </span>
                            <span className="block text-xs text-text-secondary truncate">
                                View profile
                            </span>
                        </span>
                    )}
                </Link>
            )}
        </motion.nav>
    );
};

export default Navbar;
