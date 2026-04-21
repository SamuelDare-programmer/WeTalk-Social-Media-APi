/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useState, useEffect } from 'react';

const VideoContext = createContext();

export const useVideo = () => useContext(VideoContext);

export const VideoProvider = ({ children }) => {
    const [isMuted, setIsMuted] = useState(false);
    const [activeVideoId, setActiveVideoId] = useState(null);

    useEffect(() => {
        const saved = window.localStorage.getItem('video_muted');
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setIsMuted(saved === 'true');
    }, []);

    useEffect(() => {
        window.localStorage.setItem('video_muted', String(isMuted));
    }, [isMuted]);

    const toggleMute = () => setIsMuted(prev => !prev);

    const playVideo = (id) => {
        setActiveVideoId(id);
    };

    return (
        <VideoContext.Provider value={{ isMuted, setIsMuted, toggleMute, activeVideoId, playVideo }}>
            {children}
        </VideoContext.Provider>
    );
};
