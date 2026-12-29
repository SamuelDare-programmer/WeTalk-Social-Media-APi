"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../src/context/AuthContext";
import Layout from "../../src/components/Layout";

export default function MainLayout({ children }) {
    const { user, loading } = useAuth();
    const router = useRouter();

    useEffect(() => {
        if (!loading && !user) {
            router.replace("/login");
        }
    }, [user, loading, router]);

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-bg-base animate-in fade-in">
                <div className="animate-spin rounded-full size-8 border-2 border-border-default border-t-brand-primary" aria-label="Loading" role="status" />
            </div>
        );
    }

    if (!user) {
        return null;
    }

    return <Layout>{children}</Layout>;
}
