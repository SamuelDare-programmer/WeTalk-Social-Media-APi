"use client";

import React, { useState, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useAuth } from '../../src/context/AuthContext';
import Layout from '../../src/components/Layout';

export default function MainLayout({ children }) {
    const { user, loading } = useAuth();
    const router = useRouter();
    const pathname = usePathname();

    useEffect(() => {
        if (!loading && !user) {
            router.replace('/login');
        }
    }, [user, loading, router]);

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-bg-base animate-in fade-in duration-500">
                <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-brand-primary" />
            </div>
        );
    }

    if (!user) {
        return null; // Will redirect in useEffect
    }

    return (
        <Layout>
            {children}
        </Layout>
    );
}
