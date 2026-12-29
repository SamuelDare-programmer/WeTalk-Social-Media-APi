"use client";

import React, { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "framer-motion";
import { AuthProvider } from "../src/context/AuthContext";
import { ThemeProvider } from "../src/context/ThemeContext";
import { VideoProvider } from "../src/context/VideoContext";
import { ToastProvider } from "../src/components/ui/ToastProvider";

export default function Providers({ children }) {
    const [queryClient] = useState(() => new QueryClient());

    return (
        <MotionConfig reducedMotion="user">
            <QueryClientProvider client={queryClient}>
                <ThemeProvider>
                    <ToastProvider>
                        <VideoProvider>
                            <AuthProvider>{children}</AuthProvider>
                        </VideoProvider>
                    </ToastProvider>
                </ThemeProvider>
            </QueryClientProvider>
        </MotionConfig>
    );
}
