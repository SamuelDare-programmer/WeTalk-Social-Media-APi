"use client";
import React from 'react';
import { motion } from 'framer-motion';

const Skeleton = ({ className = '', variant = 'rect' }) => {
    const variants = {
        circle: 'rounded-full',
        rect: 'rounded-xl',
        text: 'rounded-md h-4 w-full'
    };

    return (
        <div
            aria-hidden="true"
            className={`relative overflow-hidden bg-bg-muted ${variants[variant] || variants.rect} ${className}`}
        >
            <motion.div
                initial={{ x: '-100%' }}
                animate={{ x: '100%' }}
                transition={{
                    repeat: Infinity,
                    duration: 1.5,
                    ease: 'linear',
                }}
                className="absolute inset-0 bg-gradient-to-r from-transparent via-bg-base/20 to-transparent"
            />
        </div>
    );
};

export default Skeleton;
