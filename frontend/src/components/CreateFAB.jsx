"use client";
import React, { useState } from 'react';
import { Plus, Edit3, Clapperboard, X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from '../lib/react-router-dom';

const CreateFAB = () => {
    const [isOpen, setIsOpen] = useState(false);
    const navigate = useNavigate();

    const options = [
        { icon: Edit3, label: 'Chronicle Post', path: '/create/post', color: 'bg-brand-primary' },
        { icon: Clapperboard, label: 'Share Story', path: '/create/story', color: 'bg-accent-gold' }
    ];

    return (
        <div className="fixed bottom-24 right-6 xl:bottom-10 xl:right-10 z-50 flex flex-col items-end gap-4">
            <AnimatePresence>
                {isOpen && (
                    <motion.div
                        initial={{ opacity: 0, scale: 0.8, y: 20 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.8, y: 20 }}
                        className="flex flex-col items-end gap-3 mb-2"
                    >
                        {options.map((option, idx) => (
                            <button
                                key={idx}
                                onClick={() => { navigate(option.path); setIsOpen(false); }}
                                className="flex items-center gap-4 px-6 py-3 bg-bg-surface/80 backdrop-blur-xl rounded-full shadow-2xl border border-border-default hover:scale-105 active:scale-95 transition-all text-sm font-bold text-text-primary group ring-1 ring-black/5"
                            >
                                <span className="font-display tracking-tight">{option.label}</span>
                                <div className={`size-10 rounded-full ${option.color} flex items-center justify-center text-white shadow-lg shadow-black/10`}>
                                    <option.icon className="size-5" />
                                </div>
                            </button>
                        ))}
                    </motion.div>
                )}
            </AnimatePresence>

            <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => setIsOpen(!isOpen)}
                className={`size-16 ${isOpen ? 'bg-text-primary' : 'bg-brand-primary'} text-white rounded-full shadow-2xl flex items-center justify-center transition-all duration-500 relative group border-4 border-bg-surface`}
            >
                <motion.div
                    animate={{ rotate: isOpen ? 45 : 0 }}
                    transition={{ type: "spring", stiffness: 300, damping: 20 }}
                >
                    <Plus className="size-8" />
                </motion.div>

                {!isOpen && (
                    <span className="absolute right-full mr-4 px-3 py-1 bg-black/80 text-white text-[10px] font-bold rounded-lg opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none">
                        Create something new
                    </span>
                )}
            </motion.button>
        </div>
    );
};

export default CreateFAB;
