"use client";

import React, {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";

export interface VideoContextValue {
    isMuted: boolean;
    setIsMuted: React.Dispatch<React.SetStateAction<boolean>>;
    toggleMute: () => void;
    activeVideoId: string | null;
    playVideo: (id: string | null) => void;
}

const VideoContext = createContext<VideoContextValue | null>(null);

export const useVideo = (): VideoContextValue => {
    const context = useContext(VideoContext);
    if (!context) {
        throw new Error("useVideo must be used within a VideoProvider");
    }
    return context;
};

export const VideoProvider = ({ children }: { children: React.ReactNode }) => {
    const [isMuted, setIsMuted] = useState<boolean>(false);
    const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
    const hydratedRef = useRef<boolean>(false);

    useEffect(() => {
        if (typeof window === "undefined") return;
        try {
            const saved = window.localStorage.getItem("video_muted");
            setIsMuted(saved === "true");
        } catch {
            // Ignore storage errors
        } finally {
            hydratedRef.current = true;
        }
    }, []);

    useEffect(() => {
        if (!hydratedRef.current || typeof window === "undefined") return;
        try {
            window.localStorage.setItem("video_muted", String(isMuted));
        } catch {
            // Ignore storage errors
        }
    }, [isMuted]);

    const toggleMute = useCallback(() => {
        setIsMuted((prev) => !prev);
    }, []);

    const playVideo = useCallback((id: string | null) => {
        setActiveVideoId(id);
    }, []);

    const value = useMemo<VideoContextValue>(
        () => ({ isMuted, setIsMuted, toggleMute, activeVideoId, playVideo }),
        [isMuted, toggleMute, activeVideoId, playVideo]
    );

    return (
        <VideoContext.Provider value={value}>{children}</VideoContext.Provider>
    );
};