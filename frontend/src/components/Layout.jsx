"use client";
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Navbar from './Navbar';
import { Home, Compass, PlusSquare, MessageSquare, User, Menu } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useAuth } from '../context/AuthContext';

const Layout = ({ children }) => {
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    const [showMobileHeader, setShowMobileHeader] = useState(true);
    const lastScrollYRef = useRef(0);
    const pathname = usePathname() || '/';
    const { user } = useAuth();

    const isMessagesRoute = pathname === '/messages' || pathname.startsWith('/messages/');

    useEffect(() => {
        if (typeof window === 'undefined') return;

        const controlNavbar = () => {
            const currentScrollY = window.scrollY;
            if (currentScrollY <= 48) {
                setShowMobileHeader(true);
            } else if (currentScrollY > lastScrollYRef.current && currentScrollY > 100) {
                setShowMobileHeader(false);
            } else if (currentScrollY < lastScrollYRef.current) {
                setShowMobileHeader(true);
            }
            lastScrollYRef.current = currentScrollY;
        };

        window.addEventListener('scroll', controlNavbar, { passive: true });
        return () => window.removeEventListener('scroll', controlNavbar);
    }, []);

    useEffect(() => {
        if (isMobileMenuOpen) {
            setShowMobileHeader(true);
        }
    }, [isMobileMenuOpen]);

    const mobileTabs = [
        { icon: Home, label: 'Home', path: '/', matchPrefix: null },
        { icon: Compass, label: 'Explore', path: '/explore', matchPrefix: '/explore' },
        { icon: PlusSquare, label: 'Create', path: '/create/post', matchPrefix: '/create' },
        { icon: MessageSquare, label: 'Messages', path: '/messages', matchPrefix: '/messages' },
        {
            icon: User,
            label: 'Profile',
            path: user?.username ? `/profile/${user.username}` : '/profile',
            matchPrefix: '/profile',
        },
    ];

    const isTabActive = (tab) => {
        if (!tab.matchPrefix) return pathname === '/';
        return pathname === tab.matchPrefix || pathname.startsWith(`${tab.matchPrefix}/`);
    };

    const headerVisible = isMessagesRoute || showMobileHeader;

    return (
        <div className="min-h-screen bg-bg-base text-text-primary overflow-x-hidden">
            <Navbar isOpen={isMobileMenuOpen} onClose={() => setIsMobileMenuOpen(false)} />

            {/* Mobile Header */}
            <header
                className={`lg:hidden fixed top-0 left-0 right-0 h-16 bg-bg-surface/90 backdrop-blur-md border-b border-border-default flex items-center justify-between px-4 z-40 transition-transform duration-300 ${
                    headerVisible ? 'translate-y-0' : '-translate-y-full'
                }`}
            >
                <Link
                    href="/"
                    aria-label="Aura Home"
                    className="inline-flex min-h-[44px] items-center text-xl font-display font-black bg-gradient-to-r from-brand-primary to-brand-mid bg-clip-text text-transparent"
                >
                    AURA
                </Link>
                <button
                    type="button"
                    onClick={() => setIsMobileMenuOpen(true)}
                    aria-label="Open navigation menu"
                    aria-expanded={isMobileMenuOpen}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-text-secondary hover:bg-bg-subtle hover:text-text-primary active:scale-95 transition-all"
                >
                    <Menu className="size-6" aria-hidden="true" />
                </button>
            </header>

            {/* Mobile Menu Overlay */}
            <AnimatePresence>
                {isMobileMenuOpen && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={() => setIsMobileMenuOpen(false)}
                        aria-hidden="true"
                        className="fixed inset-0 bg-black/50 z-[90] lg:hidden backdrop-blur-sm"
                    />
                )}
            </AnimatePresence>

            {/* Main Content Area */}
            <main
                className={`lg:pl-[88px] min-h-screen relative transition-all pt-16 lg:pt-0 ${
                    isMessagesRoute ? 'pb-16 lg:pb-0' : 'pb-20 lg:pb-0'
                }`}
            >
                {isMessagesRoute ? (
                    children
                ) : (
                    <div className="max-w-[1100px] mx-auto px-3 sm:px-4 py-6 sm:py-8">
                        {children}
                    </div>
                )}
            </main>

            {/* Mobile Bottom Tab Bar */}
            <nav
                aria-label="Mobile navigation"
                className="lg:hidden fixed bottom-0 left-0 right-0 h-16 bg-bg-surface/95 backdrop-blur-md border-t border-border-default flex items-center justify-around px-1 z-40"
            >
                {mobileTabs.map((tab) => {
                    const active = isTabActive(tab);
                    return (
                        <Link
                            key={tab.label}
                            href={tab.path}
                            aria-label={tab.label}
                            aria-current={active ? 'page' : undefined}
                            className={`relative flex-1 min-h-[44px] min-w-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
                                active
                                    ? 'text-brand-primary font-semibold'
                                    : 'text-text-secondary hover:text-text-primary'
                            }`}
                        >
                            {active && (
                                <span
                                    aria-hidden="true"
                                    className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full bg-brand-primary"
                                />
                            )}
                            <tab.icon className="size-5 shrink-0" aria-hidden="true" />
                            <span className="text-[10px] leading-tight">{tab.label}</span>
                        </Link>
                    );
                })}
            </nav>
        </div>
    );
};

export default Layout;
