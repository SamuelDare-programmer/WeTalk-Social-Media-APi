import React from 'react';
import { motion } from 'framer-motion';

const Skeleton = ({ className, variant = 'rect' }) => {
    const variants = {
        circle: 'rounded-full',
        rect: 'rounded-xl',
        text: 'rounded-md h-4 w-full'
    };

    return (
        <div className={`relative overflow-hidden bg-rose-200/20 dark:bg-prussian-400/30 ${variants[variant]} ${className}`}>
            <motion.div
                initial={{ x: '-100%' }}
                animate={{ x: '100%' }}
                transition={{
                    repeat: Infinity,
                    duration: 1.5,
                    ease: 'linear',
                }}
                className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 dark:via-white/5 to-transparent"
            />
        </div>
    );
};

export default Skeleton;
