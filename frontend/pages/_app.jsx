import React, { useState } from 'react';
import { useRouter } from 'next/router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { ThemeProvider } from '../src/context/ThemeContext';
import { VideoProvider } from '../src/context/VideoContext';
import Layout from '../src/components/Layout';
import { Navigate } from '../src/lib/react-router-dom';
import '../src/index.css';

const publicRoutes = ['/login', '/signup', '/forgot-password', '/reset-password/confirm'];

/* eslint-disable no-unused-vars */
function AppShell({ Component: PageComponent, pageProps }) {
    const router = useRouter();
    const { user, loading } = useAuth();
    const isPublicRoute = publicRoutes.includes(router.pathname);

    if (isPublicRoute) {
        return <PageComponent {...pageProps} />;
    }

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
                <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-primary" />
            </div>
        );
    }

    if (!user) {
        return <Navigate to="/login" replace />;
    }

    return (
        <Layout>
            <PageComponent {...pageProps} />
        </Layout>
    );
}

export default function App({ Component, pageProps }) {
    const [queryClient] = useState(() => new QueryClient());

    return (
        <QueryClientProvider client={queryClient}>
            <ThemeProvider>
                <VideoProvider>
                    <AuthProvider>
                        <AppShell Component={Component} pageProps={pageProps} />
                    </AuthProvider>
                </VideoProvider>
            </ThemeProvider>
        </QueryClientProvider>
    );
}