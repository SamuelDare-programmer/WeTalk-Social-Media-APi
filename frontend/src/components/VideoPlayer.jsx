"use client";
import React, { useEffect, useRef, forwardRef, useImperativeHandle } from 'react';
import Hls from 'hls.js';

const isHlsSource = (url) => typeof url === 'string' && url.includes('.m3u8');

const VideoPlayer = forwardRef(({
    src,
    fallbackSrc,
    poster,
    className,
    muted = false,
    loop,
    autoPlay = false,
    playsInline = true,
    onPlay,
    onPause,
    onTimeUpdate,
    onLoadedMetadata,
    onClick,
    onError,
    crossOrigin,
    'aria-label': ariaLabel,
}, ref) => {
    const internalVideoRef = useRef(null);
    const hlsRef = useRef(null);
    const usedFallbackRef = useRef(false);

    useImperativeHandle(ref, () => ({
        get node() { return internalVideoRef.current; },
        play: () => internalVideoRef.current?.play(),
        pause: () => internalVideoRef.current?.pause(),
        get currentTime() { return internalVideoRef.current?.currentTime ?? 0; },
        set currentTime(val) { if (internalVideoRef.current) internalVideoRef.current.currentTime = val; },
        get duration() { return internalVideoRef.current?.duration ?? 0; },
        get muted() { return internalVideoRef.current?.muted ?? false; },
        set muted(val) { if (internalVideoRef.current) internalVideoRef.current.muted = Boolean(val); },
        get paused() { return internalVideoRef.current?.paused ?? true; },
    }));

    // Configure media source (instantiate Hls.js ONLY for .m3u8 streams)
    useEffect(() => {
        const video = internalVideoRef.current;
        if (!video) return undefined;

        usedFallbackRef.current = false;

        if (hlsRef.current) {
            hlsRef.current.destroy();
            hlsRef.current = null;
        }

        const primarySrc = src || fallbackSrc || '';
        if (!primarySrc) {
            video.removeAttribute('src');
            video.load();
            return undefined;
        }

        const applyFallback = () => {
            if (!fallbackSrc || fallbackSrc === primarySrc || usedFallbackRef.current) {
                return false;
            }
            usedFallbackRef.current = true;
            if (hlsRef.current) {
                hlsRef.current.destroy();
                hlsRef.current = null;
            }
            video.src = fallbackSrc;
            video.load();
            return true;
        };

        const handleNativeError = () => {
            applyFallback();
        };

        if (isHlsSource(primarySrc)) {
            if (video.canPlayType('application/vnd.apple.mpegurl')) {
                video.src = primarySrc;
                video.addEventListener('error', handleNativeError);
            } else if (Hls.isSupported()) {
                const hls = new Hls({
                    capLevelToPlayerSize: true,
                    autoStartLoad: true,
                });
                hlsRef.current = hls;
                hls.on(Hls.Events.ERROR, (_event, data) => {
                    if (!data?.fatal) return;
                    if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
                        if (!applyFallback()) {
                            hls.startLoad();
                        }
                    } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
                        hls.recoverMediaError();
                    } else {
                        applyFallback();
                    }
                });
                hls.loadSource(primarySrc);
                hls.attachMedia(video);
            } else if (fallbackSrc) {
                usedFallbackRef.current = true;
                video.src = fallbackSrc;
            } else {
                video.src = primarySrc;
            }
        } else {
            video.src = primarySrc;
            video.addEventListener('error', handleNativeError);
        }

        return () => {
            video.removeEventListener('error', handleNativeError);
            if (hlsRef.current) {
                hlsRef.current.destroy();
                hlsRef.current = null;
            }
        };
    }, [src, fallbackSrc]);

    // Sync play/pause independently from HLS setup so toggling autoPlay never tears down HLS
    useEffect(() => {
        const video = internalVideoRef.current;
        if (!video) return;

        if (autoPlay) {
            const playPromise = video.play();
            if (playPromise !== undefined) {
                playPromise.catch(() => {
                    // Browser autoplay policy may block unmuted playback
                });
            }
        } else {
            video.pause();
        }
    }, [autoPlay, src, fallbackSrc]);

    // Sync muted property
    useEffect(() => {
        if (internalVideoRef.current) {
            internalVideoRef.current.muted = Boolean(muted);
        }
    }, [muted]);

    return (
        <video
            ref={internalVideoRef}
            poster={poster}
            className={className}
            loop={loop}
            playsInline={playsInline}
            muted={Boolean(muted)}
            onPlay={onPlay}
            onPause={onPause}
            onTimeUpdate={onTimeUpdate}
            onLoadedMetadata={onLoadedMetadata}
            onClick={onClick}
            onError={onError}
            crossOrigin={crossOrigin}
            aria-label={ariaLabel}
            preload="metadata"
        />
    );
});

VideoPlayer.displayName = 'VideoPlayer';

export default VideoPlayer;
