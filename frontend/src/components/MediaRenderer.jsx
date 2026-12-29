"use client";
import React, { useState, useRef, useEffect } from 'react';
import { Play, Volume2, VolumeX, Maximize2, ChevronLeft, ChevronRight, ImageOff } from 'lucide-react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { useVideo } from '../context/VideoContext';
import VideoPlayer from './VideoPlayer';

function cn(...inputs) {
    return twMerge(clsx(inputs));
}

const getMediaUrl = (mediaItem, isVideo) => {
    const rawUrl = mediaItem?.view_link || mediaItem?.url || '';
    if (!rawUrl) return '';
    if (isVideo) {
        return rawUrl.replace(/\.(jpg|jpeg|png|webp)$/i, '.mp4');
    }
    return rawUrl;
};

const isItemVideo = (item) => {
    if (!item) return false;
    return Boolean(
        item.media_type?.startsWith('video') ||
        item.file_type === 'video' ||
        item.view_link?.includes('/video/upload/')
    );
};

const MediaRenderer = ({
    media,
    postId,
    onDoubleTap,
    onClick,
    showImmersiveIcon = true,
    forcePause = false,
    initialIndex = 0,
    onIndexChange,
}) => {
    const { isMuted, toggleMute, activeVideoId, playVideo } = useVideo();
    const [currentIndex, setCurrentIndex] = useState(initialIndex);
    const [isPlaying, setIsPlaying] = useState(false);
    const [failedImages, setFailedImages] = useState(() => new Set());
    const videoRef = useRef(null);
    const touchStartRef = useRef(null);

    useEffect(() => {
        setCurrentIndex(initialIndex);
    }, [initialIndex]);

    const safeMedia = Array.isArray(media) ? media : [];
    const boundedIndex = safeMedia.length > 0 ? Math.min(currentIndex, safeMedia.length - 1) : 0;
    const currentMedia = safeMedia[boundedIndex];
    const isVideo = isItemVideo(currentMedia);

    const hlsUrl = currentMedia?.hls_url || '';
    const optimizedUrl = currentMedia?.optimized_url || (currentMedia ? getMediaUrl(currentMedia, isVideo) : '');
    const thumbUrl = currentMedia?.thumbnail_url ||
        (isVideo && currentMedia?.view_link ? currentMedia.view_link.replace(/\.[^/.]+$/, '.jpg') : undefined);

    const videoSrc = isVideo ? (hlsUrl || optimizedUrl) : '';
    const displayUrl = isVideo ? videoSrc : getMediaUrl(currentMedia, false);

    useEffect(() => {
        if (isVideo && videoRef.current) {
            videoRef.current.muted = Boolean(isMuted);
        }
    }, [isMuted, isVideo, boundedIndex]);

    useEffect(() => {
        if (!isVideo) {
            setIsPlaying(false);
            return undefined;
        }
        const player = videoRef.current;
        if (!player) return undefined;

        const node = player.node || player;
        if (!(node instanceof Element)) return undefined;

        const observer = new IntersectionObserver(
            ([entry]) => {
                if (!entry.isIntersecting && isPlaying) {
                    player.pause();
                    setIsPlaying(false);
                }
            },
            { threshold: 0.5 }
        );

        observer.observe(node);
        return () => observer.disconnect();
    }, [isVideo, isPlaying, boundedIndex]);

    useEffect(() => {
        if (isVideo && videoRef.current) {
            if ((activeVideoId !== postId || forcePause) && isPlaying) {
                videoRef.current.pause();
                setIsPlaying(false);
            }
        }
    }, [activeVideoId, postId, isPlaying, isVideo, forcePause, boundedIndex]);

    if (!currentMedia) return null;

    const isCarousel = safeMedia.length > 1;

    const goToSlide = (nextIndex) => {
        const clamped = (nextIndex + safeMedia.length) % safeMedia.length;
        setCurrentIndex(clamped);
        setIsPlaying(false);
        onIndexChange?.(clamped);
    };

    const handleNext = (e) => {
        e.stopPropagation();
        goToSlide(boundedIndex + 1);
    };

    const handlePrev = (e) => {
        e.stopPropagation();
        goToSlide(boundedIndex - 1);
    };

    const handleTouchStart = (e) => {
        if (!isCarousel || e.touches.length !== 1) return;
        touchStartRef.current = {
            x: e.touches[0].clientX,
            y: e.touches[0].clientY,
        };
    };

    const handleTouchEnd = (e) => {
        if (!isCarousel || !touchStartRef.current || e.changedTouches.length !== 1) return;
        const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
        const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
        touchStartRef.current = null;

        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
            if (dx < 0) {
                goToSlide(boundedIndex + 1);
            } else {
                goToSlide(boundedIndex - 1);
            }
        }
    };

    const togglePlay = (e) => {
        e.stopPropagation();
        if (!videoRef.current) return;
        if (isPlaying) {
            videoRef.current.pause();
            setIsPlaying(false);
        } else {
            const p = videoRef.current.play();
            if (p && typeof p.catch === 'function') {
                p.catch(() => {});
            }
            setIsPlaying(true);
            playVideo(postId);
        }
    };

    const handleToggleMute = (e) => {
        e.stopPropagation();
        toggleMute();
    };

    const handleExpandClick = (e) => {
        e.stopPropagation();
        onClick?.();
    };

    const imageFailed = !isVideo && (!displayUrl || failedImages.has(displayUrl));

    return (
        <div
            className="relative group rounded-xl overflow-hidden bg-black aspect-square max-h-[600px] w-full flex items-center justify-center cursor-pointer mx-auto select-none"
            onClick={onClick}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
        >
            {isVideo ? (
                <div
                    className="relative w-full h-full flex items-center justify-center"
                    onClick={togglePlay}
                    onDoubleClick={(e) => {
                        e.stopPropagation();
                        onDoubleTap?.();
                    }}
                >
                    <VideoPlayer
                        ref={videoRef}
                        src={videoSrc}
                        fallbackSrc={optimizedUrl}
                        poster={thumbUrl}
                        className="w-full h-full object-contain"
                        loop
                        playsInline
                        muted={Boolean(isMuted)}
                        autoPlay={isPlaying && !forcePause}
                        onPlay={() => setIsPlaying(true)}
                        onPause={() => setIsPlaying(false)}
                        crossOrigin="anonymous"
                        aria-label={currentMedia.alt || 'Post video'}
                    />

                    {/* Play Indicator */}
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        {!isPlaying && (
                            <div className="bg-black/55 p-4 rounded-full backdrop-blur-sm border border-white/15">
                                <Play className="text-white fill-white size-8" aria-hidden="true" />
                            </div>
                        )}
                    </div>

                    {/* Mute Button */}
                    <div className="absolute bottom-3 right-3 flex gap-2 pointer-events-auto z-20">
                        <button
                            type="button"
                            onClick={handleToggleMute}
                            aria-label={isMuted ? 'Unmute video' : 'Mute video'}
                            aria-pressed={!isMuted}
                            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-md hover:bg-black/80 transition-colors border border-white/15"
                        >
                            {isMuted ? (
                                <VolumeX className="size-5" aria-hidden="true" />
                            ) : (
                                <Volume2 className="size-5" aria-hidden="true" />
                            )}
                        </button>
                    </div>
                </div>
            ) : (
                <div
                    className="relative w-full h-full flex items-center justify-center"
                    onDoubleClick={(e) => {
                        e.stopPropagation();
                        onDoubleTap?.();
                    }}
                >
                    {imageFailed ? (
                        <div className="flex flex-col items-center justify-center gap-2 text-white/75 p-6">
                            <ImageOff className="size-8" aria-hidden="true" />
                            <span className="text-xs font-medium">Image unavailable</span>
                        </div>
                    ) : (
                        <img
                            src={displayUrl}
                            alt={currentMedia.alt || 'Post media'}
                            className="w-full h-full object-contain"
                            loading="lazy"
                            onError={() => {
                                setFailedImages((prev) => {
                                    const next = new Set(prev);
                                    next.add(displayUrl);
                                    return next;
                                });
                            }}
                        />
                    )}
                </div>
            )}

            {/* Carousel Navigation */}
            {isCarousel && (
                <>
                    <button
                        type="button"
                        onClick={handlePrev}
                        aria-label="Previous slide"
                        className="absolute left-2 top-1/2 -translate-y-1/2 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-black/60 text-white opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity hover:bg-black/80 z-20 border border-white/10"
                    >
                        <ChevronLeft className="size-5 sm:size-6" aria-hidden="true" />
                    </button>
                    <button
                        type="button"
                        onClick={handleNext}
                        aria-label="Next slide"
                        className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-black/60 text-white opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity hover:bg-black/80 z-20 border border-white/10"
                    >
                        <ChevronRight className="size-5 sm:size-6" aria-hidden="true" />
                    </button>

                    {/* Clickable Slide Dots */}
                    <div
                        className="absolute bottom-2 left-1/2 -translate-x-1/2 flex items-center max-w-[calc(100%-8rem)] overflow-x-auto hide-scrollbar rounded-full bg-black/35 backdrop-blur-md z-20 px-1"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {safeMedia.map((_, idx) => (
                            <button
                                key={idx}
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    goToSlide(idx);
                                }}
                                aria-label={`Go to slide ${idx + 1} of ${safeMedia.length}`}
                                aria-current={idx === boundedIndex ? 'true' : undefined}
                                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full focus-visible:outline-white"
                            >
                                <span
                                    className={cn(
                                        'size-2 rounded-full transition-all',
                                        idx === boundedIndex ? 'bg-white scale-125' : 'bg-white/50 hover:bg-white/80'
                                    )}
                                />
                            </button>
                        ))}
                    </div>

                    {/* Index Badge */}
                    <div
                        className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/65 backdrop-blur-md text-white text-xs font-semibold z-20"
                        aria-live="polite"
                    >
                        {boundedIndex + 1} / {safeMedia.length}
                    </div>
                </>
            )}

            {/* Expand Button */}
            {showImmersiveIcon && onClick && (
                <button
                    type="button"
                    onClick={handleExpandClick}
                    aria-label="View full screen"
                    className="absolute top-3 right-3 z-20 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-black/60 backdrop-blur-md text-white border border-white/15 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity hover:bg-black/80"
                >
                    <Maximize2 className="size-4 sm:size-5" aria-hidden="true" />
                </button>
            )}
        </div>
    );
};

export default MediaRenderer;
