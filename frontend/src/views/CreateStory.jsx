"use client";
import React, { useState, useEffect, useRef } from 'react';
import { Clapperboard, X, Loader2, Info, Volume2, VolumeX } from 'lucide-react';
import { useRouter } from 'next/navigation';
import axios from '../api/axios';
import { useToast } from '../components/ui/ToastProvider';
import { extractApiError } from '../utils/errors';

const MAX_FILE_SIZE = 30 * 1024 * 1024; // 30MB
const MAX_CAPTION_LENGTH = 500;
const ALLOWED_MIME_TYPES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'video/mp4',
    'video/quicktime',
    'video/webm',
]);
const ALLOWED_ACCEPT =
    'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm';

const CreateStory = () => {
    const [selectedFile, setSelectedFile] = useState(null);
    const [previewUrl, setPreviewUrl] = useState(null);
    const [caption, setCaption] = useState('');
    const [isMuted, setIsMuted] = useState(true);
    const [loading, setLoading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);

    const router = useRouter();
    const toast = useToast();
    const [isSubmitted, setIsSubmitted] = useState(false);
    const previewUrlRef = useRef(null);

    const isDirty = !isSubmitted && (Boolean(selectedFile) || caption.trim().length > 0);
    const isVideo = Boolean(selectedFile?.type?.startsWith('video/'));

    useEffect(() => {
        previewUrlRef.current = previewUrl;
    }, [previewUrl]);

    useEffect(() => {
        return () => {
            if (previewUrlRef.current) {
                try {
                    URL.revokeObjectURL(previewUrlRef.current);
                } catch {
                    // ignore
                }
            }
        };
    }, []);

    useEffect(() => {
        if (!isDirty) return undefined;
        const handleBeforeUnload = (e) => {
            e.preventDefault();
            e.returnValue = '';
        };
        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [isDirty]);

    const clearMedia = () => {
        if (previewUrl) {
            URL.revokeObjectURL(previewUrl);
        }
        setSelectedFile(null);
        setPreviewUrl(null);
        setUploadProgress(0);
    };

    const handleFileChange = (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;

        if (!ALLOWED_MIME_TYPES.has(file.type)) {
            toast.error('Unsupported format. Use JPEG, PNG, WEBP, GIF, MP4, MOV, or WEBM.');
            return;
        }
        if (file.size > MAX_FILE_SIZE) {
            toast.error('File exceeds the 30MB maximum size limit.');
            return;
        }

        if (previewUrl) {
            URL.revokeObjectURL(previewUrl);
        }
        setSelectedFile(file);
        setPreviewUrl(URL.createObjectURL(file));
        setIsMuted(true);
    };

    const handleSubmit = async () => {
        if (!selectedFile || loading) return;

        setLoading(true);
        setUploadProgress(0);
        try {
            const formData = new FormData();
            formData.append('file', selectedFile);
            const uploadEndpoint = isVideo ? '/posts/upload/video' : '/posts/upload/image';

            const uploadRes = await axios.post(uploadEndpoint, formData, {
                headers: { 'Content-Type': 'multipart/form-data' },
                onUploadProgress: (progressEvent) => {
                    const total = progressEvent.total || selectedFile.size || 1;
                    const pct = Math.min(99, Math.round(((progressEvent.loaded || 0) / total) * 100));
                    setUploadProgress(pct);
                },
            });

            const mediaId = uploadRes.data?.media_id;
            if (!mediaId) {
                throw new Error('Upload succeeded without returning a media ID.');
            }

            await axios.post('/stories/', {
                media_id: mediaId,
                caption: caption.trim() || undefined,
            });

            setUploadProgress(100);
            setIsSubmitted(true);
            if (isVideo) {
                toast.info('Your video is processing and will appear in your story shortly.');
            } else {
                toast.success('Story shared!');
            }
            router.push('/');
        } catch (err) {
            toast.error(extractApiError(err, 'Failed to share story. Please try again.'));
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-[calc(100dvh-100px)] flex flex-col items-center justify-center px-4 py-6">
            <div className="relative w-full max-w-md aspect-[9/16] max-h-[82dvh] bg-bg-surface rounded-[2rem] shadow-2xl overflow-hidden flex flex-col border border-border-default">
                {previewUrl ? (
                    <div className="relative flex-1 flex flex-col h-full">
                        <div className="relative flex-1 bg-black overflow-hidden h-full">
                            {isVideo ? (
                                <video
                                    src={previewUrl}
                                    className="w-full h-full object-cover"
                                    autoPlay
                                    loop
                                    muted={isMuted}
                                    playsInline
                                />
                            ) : (
                                <img
                                    src={previewUrl}
                                    className="w-full h-full object-cover"
                                    alt="Story preview"
                                />
                            )}

                            {/* Gradient Overlay */}
                            <div
                                className="absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-black/85 pointer-events-none"
                                aria-hidden="true"
                            />

                            {/* Active Overlay Controls */}
                            <div className="absolute top-4 right-4 flex flex-col gap-2 z-20">
                                <button
                                    type="button"
                                    onClick={clearMedia}
                                    disabled={loading}
                                    aria-label="Remove selected media"
                                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-black/55 backdrop-blur-md text-white hover:bg-black/75 transition-colors disabled:opacity-50"
                                >
                                    <X className="size-5" aria-hidden="true" />
                                </button>
                                {isVideo && (
                                    <button
                                        type="button"
                                        onClick={() => setIsMuted((prev) => !prev)}
                                        aria-label={isMuted ? 'Unmute video preview' : 'Mute video preview'}
                                        aria-pressed={!isMuted}
                                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-black/55 backdrop-blur-md text-white hover:bg-black/75 transition-colors"
                                    >
                                        {isMuted ? (
                                            <VolumeX className="size-5" aria-hidden="true" />
                                        ) : (
                                            <Volume2 className="size-5" aria-hidden="true" />
                                        )}
                                    </button>
                                )}
                            </div>
                        </div>

                        {/* Upload Progress Bar */}
                        {loading && (
                            <div
                                className="absolute top-4 left-4 right-16 z-20 space-y-1"
                                role="status"
                                aria-live="polite"
                            >
                                <div className="flex justify-between text-xs font-bold text-white drop-shadow">
                                    <span>Uploading…</span>
                                    <span className="tabular-nums">{uploadProgress}%</span>
                                </div>
                                <div className="h-2 w-full overflow-hidden rounded-full bg-white/25">
                                    <div
                                        className="h-full bg-white transition-[width] duration-150"
                                        style={{ width: `${uploadProgress}%` }}
                                    />
                                </div>
                            </div>
                        )}

                        {/* Caption Input + Counter */}
                        <div className="absolute bottom-20 left-0 right-0 z-20 px-5 space-y-1.5">
                            <label htmlFor="story-caption" className="sr-only">
                                Story caption
                            </label>
                            <div className="bg-black/45 backdrop-blur-md rounded-xl border border-white/20 px-3 py-1">
                                <input
                                    id="story-caption"
                                    type="text"
                                    maxLength={MAX_CAPTION_LENGTH}
                                    value={caption}
                                    onChange={(e) => setCaption(e.target.value)}
                                    placeholder="Add a caption…"
                                    className="w-full min-h-[44px] bg-transparent text-white placeholder-white/75 text-center outline-none font-medium text-base"
                                />
                            </div>
                            <p className="text-right text-xs text-white/85 font-medium tabular-nums">
                                {caption.length}/{MAX_CAPTION_LENGTH}
                            </p>
                        </div>

                        {/* Footer Actions */}
                        <div className="absolute bottom-5 left-0 right-0 px-5 flex gap-3 z-20">
                            <button
                                type="button"
                                onClick={() => router.push('/')}
                                disabled={loading}
                                className="flex-1 min-h-[48px] bg-black/45 backdrop-blur-md text-white text-sm font-bold rounded-full hover:bg-black/65 transition-colors border border-white/20 font-display disabled:opacity-50"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={handleSubmit}
                                disabled={loading}
                                className="flex-[2] min-h-[48px] px-6 bg-brand-primary text-on-brand text-sm font-bold rounded-full hover:bg-primary-hover transition-colors shadow-xl flex items-center justify-center gap-2 disabled:opacity-60 font-display"
                            >
                                {loading ? (
                                    <>
                                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                                        Sharing…
                                    </>
                                ) : (
                                    'Share Story'
                                )}
                            </button>
                        </div>
                    </div>
                ) : (
                    <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
                        <div className="size-20 bg-brand-primary/10 rounded-full flex items-center justify-center">
                            <Clapperboard className="size-10 text-brand-primary" aria-hidden="true" />
                        </div>
                        <h1 className="text-2xl font-bold text-text-primary font-display">
                            Share a Story
                        </h1>
                        <p className="text-text-secondary text-sm max-w-xs">
                            Your story stays visible for 24 hours.
                        </p>
                        <p className="text-xs text-text-tertiary">
                            Max 30MB · JPEG, PNG, WEBP, GIF, MP4, MOV, WEBM
                        </p>

                        <label className="inline-flex min-h-[48px] items-center justify-center px-8 bg-brand-primary text-on-brand text-sm font-bold rounded-full shadow-lg hover:bg-primary-hover transition-colors cursor-pointer font-display mt-2">
                            Select Media
                            <input
                                type="file"
                                className="hidden"
                                accept={ALLOWED_ACCEPT}
                                onChange={handleFileChange}
                            />
                        </label>
                    </div>
                )}
            </div>

            <p className="mt-5 text-text-secondary flex items-center gap-2 text-xs text-center">
                <Info className="size-4 shrink-0" aria-hidden="true" />
                Vertical photos or videos (9:16) look best in stories.
            </p>
        </div>
    );
};

export default CreateStory;
