"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../src/context/AuthContext";

export default function AuthLayout({ children }) {
    const { user, loading } = useAuth();
    const router = useRouter();

    useEffect(() => {
        if (!loading && user) {
            router.replace("/");
        }
    }, [user, loading, router]);

    if (loading || user) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-bg-base">
                <div className="animate-spin rounded-full size-8 border-2 border-border-default border-t-brand-primary" aria-label="Loading" role="status" />
            </div>
        );
    }

    return <>{children}</>;
}
