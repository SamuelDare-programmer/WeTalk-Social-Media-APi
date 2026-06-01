import React from 'react';
import { motion } from 'framer-motion';

const LoadingScreen = () => {
    return (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-bg-surface backdrop-blur-sm transition-colors duration-300">
            <motion.div
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{
                    opacity: [0.5, 1, 0.5],
                    scale: [0.9, 1.1, 0.9]
                }}
                transition={{
                    duration: 2,
                    repeat: Infinity,
                    ease: "easeInOut"
                }}
                className="relative flex items-center justify-center size-24 bg-brand-primary rounded-3xl shadow-2xl overflow-hidden"
            >
                {/* Inner glowing pulse */}
                <motion.div
                    animate={{ scale: [1, 1.5, 1], opacity: [0.8, 0, 0.8] }}
                    transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
                    className="absolute inset-0 bg-brand-mid rounded-3xl"
                />
                <span className="relative z-10 text-bg-base dark:text-text-primary font-display font-black text-5xl tracking-tighter">
                    A
                </span>
            </motion.div>
        </div>
    );
};

export default LoadingScreen;
