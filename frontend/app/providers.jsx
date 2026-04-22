"use client";

import React, { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../src/context/AuthContext';
import { ThemeProvider } from '../src/context/ThemeContext';
import { VideoProvider } from '../src/context/VideoContext';

export default function Providers({ children }) {
    const [queryClient] = useState(() => new QueryClient());

    return (
        <QueryClientProvider client={queryClient}>
            <ThemeProvider>
                <VideoProvider>
                    <AuthProvider>
                        {children}
                    </AuthProvider>
                </VideoProvider>
            </ThemeProvider>
        </QueryClientProvider>
    );
}
