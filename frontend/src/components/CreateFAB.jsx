"use client";
import React, { useEffect, useState } from 'react';
import { Plus, Edit3, Clapperboard, X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePathname, useRouter } from 'next/navigation';

const HIDDEN_PREFIXES = ['/messages', '/shorts', '/create'];

const CreateFAB = () => {
    const [isOpen, setIsOpen] = useState(false);
    const router = useRouter();
    const pathname = usePathname() || '/';

    const shouldHide = HIDDEN_PREFIXES.some(
        (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
    );

    useEffect(() => {
        if (!isOpen) return;
        const onKeyDown = (event) => {
            if (event.key === 'Escape') {
                setIsOpen(false);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isOpen]);

    if (shouldHide) {
        return null;
    }

    const options = [
        {
            icon: Edit3,
            label: 'New Post',
            path: '/create/post',
            chipClass: 'bg-brand-primary text-on-brand',
        },
        {
            icon: Clapperboard,
            label: 'Share Story',
            path: '/create/story',
            chipClass: 'bg-accent-gold text-on-gold',
        },
    ];

    return (
        <div className="fixed bottom-20 lg:bottom-8 right-6 z-40 flex flex-col items-end gap-3">
            <AnimatePresence>
                {isOpen && (
                    <motion.div
                        id="create-fab-menu"
                        role="menu"
                        aria-label="Create options"
                        initial={{ opacity: 0, scale: 0.85, y: 12 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.85, y: 12 }}
                        transition={{ duration: 0.18 }}
                        className="flex flex-col items-end gap-3 mb-1"
                    >
                        {options.map((option) => (
                            <button
                                key={option.path}
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                    setIsOpen(false);
                                    router.push(option.path);
                                }}
                                className="flex items-center gap-3 pl-5 pr-2 py-2 min-h-[48px] bg-bg-surface/95 backdrop-blur-xl rounded-full shadow-xl border border-border-default hover:bg-bg-subtle active:scale-95 transition-all text-sm font-bold text-text-primary"
                            >
                                <span className="font-display tracking-tight">{option.label}</span>
                                <span
                                    className={`size-10 rounded-full flex items-center justify-center shadow-md ${option.chipClass}`}
                                >
                                    <option.icon className="size-5" aria-hidden="true" />
                                </span>
                            </button>
                        ))}
                    </motion.div>
                )}
            </AnimatePresence>

            <motion.button
                type="button"
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => setIsOpen((prev) => !prev)}
                aria-label={isOpen ? 'Close create menu' : 'Create something new'}
                aria-expanded={isOpen}
                aria-controls="create-fab-menu"
                className={`size-14 rounded-full shadow-2xl flex items-center justify-center transition-colors relative group border-2 ${
                    isOpen
                        ? 'bg-bg-muted text-text-primary border-border-default hover:bg-bg-subtle'
                        : 'bg-brand-primary hover:bg-primary-hover text-on-brand border-bg-surface'
                }`}
            >
                {isOpen ? (
                    <X className="size-6" aria-hidden="true" />
                ) : (
                    <Plus className="size-7" aria-hidden="true" />
                )}

                {!isOpen && (
                    <span className="hidden lg:block absolute right-full mr-3 px-3 py-1.5 bg-bg-surface text-text-primary border border-border-default shadow-md text-xs font-semibold rounded-lg opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none">
                        Create
                    </span>
                )}
            </motion.button>
        </div>
    );
};

export default CreateFAB;
