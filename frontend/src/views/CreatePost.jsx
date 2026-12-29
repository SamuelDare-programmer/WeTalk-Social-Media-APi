"use client";
import React, { useState, useEffect, useRef } from 'react';
import {
    Image as ImageIcon,
    X,
    MapPin,
    Loader2,
    Search,
    Plus,
    ChevronLeft,
    ChevronRight,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import axios from '../api/axios';
import { useAuth } from '../context/AuthContext';
import UserAvatar from '../components/UserAvatar';
import Dialog from '../components/ui/Dialog';
import { useToast } from '../components/ui/ToastProvider';
import { getId } from '../utils/ids';
import { extractApiError } from '../utils/errors';

const MAX_FILE_SIZE = 30 * 1024 * 1024; // 30MB
const MAX_MEDIA_COUNT = 10;
const MAX_CAPTION_LENGTH = 2200;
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

const CreatePost = () => {
    const [caption, setCaption] = useState('');
    const [selectedFiles, setSelectedFiles] = useState([]);
    const [previews, setPreviews] = useState([]);
    const [loading, setLoading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);
    const [isLocationModalOpen, setIsLocationModalOpen] = useState(false);
    const [locationQuery, setLocationQuery] = useState('');
    const [locationResults, setLocationResults] = useState([]);
    const [isSearchingLocation, setIsSearchingLocation] = useState(false);
    const [isCreatingLocation, setIsCreatingLocation] = useState(false);
    const [selectedLocation, setSelectedLocation] = useState(null);
    const [recentLocations, setRecentLocations] = useState([]);
    const [userCoords, setUserCoords] = useState(null);
    const [isCustomLocationMode, setIsCustomLocationMode] = useState(false);
    const [customLocation, setCustomLocation] = useState({
        name: '',
        city: '',
        state: '',
        country: '',
    });
    const [shake, setShake] = useState(false);

    const { user } = useAuth();
    const router = useRouter();
    const toast = useToast();

    const [isSubmitted, setIsSubmitted] = useState(false);
    const previewUrlsRef = useRef([]);

    const isDirty =
        !isSubmitted &&
        (caption.trim().length > 0 || selectedFiles.length > 0 || Boolean(selectedLocation));

    // Load recent locations on mount
    useEffect(() => {
        try {
            const savedRecents = localStorage.getItem('recent_locations');
            if (savedRecents) {
                const parsed = JSON.parse(savedRecents);
                if (Array.isArray(parsed)) setRecentLocations(parsed);
            }
        } catch {
            setRecentLocations([]);
        }
    }, []);

    // Keep ref synced for unmount object URL revocation
    useEffect(() => {
        previewUrlsRef.current = previews.map((p) => p.url);
    }, [previews]);

    useEffect(() => {
        return () => {
            previewUrlsRef.current.forEach((url) => {
                try {
                    URL.revokeObjectURL(url);
                } catch {
                    // ignore
                }
            });
        };
    }, []);

    // Warn user before leaving page with unsaved draft
    useEffect(() => {
        if (!isDirty) return undefined;
        const handleBeforeUnload = (e) => {
            e.preventDefault();
            e.returnValue = '';
        };
        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [isDirty]);

    // Debounced location search
    useEffect(() => {
        const timer = setTimeout(async () => {
            if (locationQuery.trim().length < 2) {
                if (!locationQuery.trim()) setLocationResults([]);
                return;
            }
            setIsSearchingLocation(true);
            try {
                let url = `/discovery/search?q=${encodeURIComponent(locationQuery.trim())}&type=place`;
                if (userCoords) {
                    url += `&lat=${encodeURIComponent(userCoords.latitude)}&lng=${encodeURIComponent(userCoords.longitude)}`;
                }
                const res = await axios.get(url);
                setLocationResults(Array.isArray(res.data) ? res.data : []);
            } catch (err) {
                setLocationResults([]);
                toast.error(extractApiError(err, 'Failed to search locations.'));
            } finally {
                setIsSearchingLocation(false);
            }
        }, 450);

        return () => clearTimeout(timer);
    }, [locationQuery, userCoords, toast]);

    const triggerShake = () => {
        setShake(true);
        setTimeout(() => setShake(false), 500);
    };

    const handleFileChange = (e) => {
        const incoming = Array.from(e.target.files || []);
        e.target.value = '';
        if (incoming.length === 0) return;

        const remainingSlots = MAX_MEDIA_COUNT - selectedFiles.length;
        if (remainingSlots <= 0) {
            triggerShake();
            toast.error(`You can attach up to ${MAX_MEDIA_COUNT} media items per post.`);
            return;
        }

        const rejectedType = [];
        const rejectedSize = [];
        const validFiles = [];

        incoming.forEach((file) => {
            if (!ALLOWED_MIME_TYPES.has(file.type)) {
                rejectedType.push(file.name);
            } else if (file.size > MAX_FILE_SIZE) {
                rejectedSize.push(file.name);
            } else {
                validFiles.push(file);
            }
        });

        let truncated = false;
        const accepted = validFiles.slice(0, remainingSlots);
        if (validFiles.length > remainingSlots) {
            truncated = true;
        }

        if (rejectedType.length > 0) {
            triggerShake();
            toast.error(
                `Unsupported format (${rejectedType.join(', ')}). Use JPEG, PNG, WEBP, GIF, MP4, MOV, or WEBM.`
            );
        }
        if (rejectedSize.length > 0) {
            triggerShake();
            toast.error(`File exceeds 30MB limit: ${rejectedSize.join(', ')}`);
        }
        if (truncated) {
            toast.info(`Only the first ${MAX_MEDIA_COUNT} items were added.`);
        }

        if (accepted.length > 0) {
            const newPreviews = accepted.map((file) => ({
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                url: URL.createObjectURL(file),
                type: file.type,
                name: file.name,
            }));
            setSelectedFiles((prev) => [...prev, ...accepted]);
            setPreviews((prev) => [...prev, ...newPreviews]);
        }
    };

    const removeFile = (index) => {
        setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
        setPreviews((prev) => {
            const target = prev[index];
            if (target?.url) URL.revokeObjectURL(target.url);
            return prev.filter((_, i) => i !== index);
        });
    };

    const moveFile = (fromIndex, toIndex) => {
        if (toIndex < 0 || toIndex >= selectedFiles.length) return;
        setSelectedFiles((prev) => {
            const next = [...prev];
            const [item] = next.splice(fromIndex, 1);
            next.splice(toIndex, 0, item);
            return next;
        });
        setPreviews((prev) => {
            const next = [...prev];
            const [item] = next.splice(fromIndex, 1);
            next.splice(toIndex, 0, item);
            return next;
        });
    };

    const handleSelectLocation = (place) => {
        setSelectedLocation(place);
        setIsLocationModalOpen(false);
        setIsCustomLocationMode(false);
        setLocationQuery('');
        setLocationResults([]);

        const placeId = getId(place);
        const newRecents = [place, ...recentLocations.filter((p) => getId(p) !== placeId)].slice(0, 5);
        setRecentLocations(newRecents);
        try {
            localStorage.setItem('recent_locations', JSON.stringify(newRecents));
        } catch {
            // ignore storage quota errors
        }
    };

    const handleGetCurrentLocation = () => {
        if (!navigator.geolocation) {
            toast.error('Geolocation is not supported by your browser.');
            return;
        }
        setIsSearchingLocation(true);
        navigator.geolocation.getCurrentPosition(
            async (position) => {
                const { latitude, longitude } = position.coords;
                setUserCoords({ latitude, longitude });
                try {
                    const res = await axios.get(
                        `/discovery/geocode/reverse?lat=${encodeURIComponent(latitude)}&lng=${encodeURIComponent(longitude)}`
                    );
                    if (res.data?.name) {
                        setLocationQuery(res.data.name);
                    }
                } catch (err) {
                    toast.error(extractApiError(err, 'Could not determine your place name.'));
                } finally {
                    setIsSearchingLocation(false);
                }
            },
            () => {
                setIsSearchingLocation(false);
                toast.error('Unable to retrieve your current location.');
            }
        );
    };

    const handleCustomLocationSubmit = async (e) => {
        e.preventDefault();
        if (!customLocation.name.trim() || !customLocation.country.trim()) {
            toast.error('Place name and country are required.');
            return;
        }
        setIsCreatingLocation(true);
        try {
            const res = await axios.post('/discovery/places/custom', {
                name: customLocation.name.trim(),
                city: customLocation.city.trim() || undefined,
                state: customLocation.state.trim() || undefined,
                country: customLocation.country.trim(),
            });
            handleSelectLocation(res.data);
            setCustomLocation({ name: '', city: '', state: '', country: '' });
            toast.success('Custom location added.');
        } catch (err) {
            toast.error(extractApiError(err, 'Failed to create custom location.'));
        } finally {
            setIsCreatingLocation(false);
        }
    };

    const handleSubmit = async (e) => {
        e?.preventDefault();
        if ((selectedFiles.length === 0 && !caption.trim()) || loading) return;

        setLoading(true);
        setUploadProgress(0);
        const hasVideo = selectedFiles.some((f) => f.type.startsWith('video/'));

        try {
            const loadedByFile = new Array(selectedFiles.length).fill(0);
            const totalBytes = selectedFiles.reduce((sum, f) => sum + (f.size || 1), 0);

            const mediaIds = [];
            for (let i = 0; i < selectedFiles.length; i += 1) {
                const file = selectedFiles[i];
                const formData = new FormData();
                formData.append('file', file);
                const isVideo = file.type.startsWith('video/');
                const uploadEndpoint = isVideo ? '/posts/upload/video' : '/posts/upload/image';

                const res = await axios.post(uploadEndpoint, formData, {
                    headers: { 'Content-Type': 'multipart/form-data' },
                    onUploadProgress: (progressEvent) => {
                        loadedByFile[i] = progressEvent.loaded || 0;
                        const loadedSum = loadedByFile.reduce((acc, v) => acc + v, 0);
                        const pct = Math.min(99, Math.round((loadedSum / Math.max(1, totalBytes)) * 100));
                        setUploadProgress(pct);
                    },
                });
                loadedByFile[i] = file.size || 1;
                if (res.data?.media_id) {
                    mediaIds.push(res.data.media_id);
                }
            }

            // Always send media_ids array ([] for text-only posts)
            await axios.post('/posts/', {
                caption: caption.trim(),
                media_ids: mediaIds,
                location_id: getId(selectedLocation) || undefined,
            });

            setUploadProgress(100);
            setIsSubmitted(true);

            if (hasVideo) {
                toast.info('Your video is processing and will appear shortly.');
            } else {
                toast.success('Post published!');
            }
            router.push('/');
        } catch (err) {
            toast.error(extractApiError(err, 'Failed to publish post. Please try again.'));
        } finally {
            setLoading(false);
        }
    };

    const userDisplayName =
        `${user?.first_name || ''} ${user?.last_name || ''}`.trim() || user?.username || 'You';
    const canSubmit = (selectedFiles.length > 0 || caption.trim().length > 0) && !loading;

    return (
        <>
            <div className="max-w-[820px] mx-auto px-4 py-6 sm:py-8">
                {/* Header */}
                <div className="flex items-center justify-between gap-4 mb-6">
                    <h1 className="text-2xl sm:text-3xl font-display font-bold text-text-primary">
                        Create Post
                    </h1>
                    <button
                        type="button"
                        onClick={handleSubmit}
                        disabled={!canSubmit}
                        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-brand-primary px-7 text-sm font-bold text-on-brand shadow-md hover:bg-primary-hover disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-display"
                    >
                        {loading ? (
                            <>
                                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                                Posting…
                            </>
                        ) : (
                            'Post'
                        )}
                    </button>
                </div>

                {/* Upload Progress Bar */}
                {loading && selectedFiles.length > 0 && (
                    <div className="mb-4 space-y-1.5" role="status" aria-live="polite">
                        <div className="flex justify-between text-xs font-semibold text-text-secondary">
                            <span>Uploading media…</span>
                            <span className="tabular-nums">{uploadProgress}%</span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-bg-muted">
                            <div
                                className="h-full bg-brand-primary transition-[width] duration-150"
                                style={{ width: `${uploadProgress}%` }}
                            />
                        </div>
                    </div>
                )}

                <div
                    className={`bg-bg-surface border border-border-default rounded-3xl overflow-hidden shadow-sm flex flex-col md:flex-row min-h-[480px] ${
                        shake ? 'animate-shake' : ''
                    }`}
                >
                    {/* Media Upload Area */}
                    <div className="flex-1 bg-bg-base/40 border-b md:border-b-0 md:border-r border-border-default flex flex-col p-4">
                        {previews.length > 0 ? (
                            <div className="flex flex-col gap-4 h-full">
                                <div className="grid grid-cols-2 gap-3 overflow-y-auto content-start">
                                    {previews.map((preview, idx) => (
                                        <div
                                            key={preview.id}
                                            className="relative aspect-square rounded-2xl overflow-hidden bg-black border border-border-default"
                                        >
                                            {preview.type.startsWith('video/') ? (
                                                <video
                                                    src={preview.url}
                                                    className="w-full h-full object-cover"
                                                    controls
                                                    playsInline
                                                />
                                            ) : (
                                                <img
                                                    src={preview.url}
                                                    className="w-full h-full object-cover"
                                                    alt={`Preview slide ${idx + 1}`}
                                                />
                                            )}

                                            {/* Slide Badge */}
                                            <span className="absolute top-2 left-2 inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded-full bg-black/70 px-2 text-xs font-bold text-white backdrop-blur-sm">
                                                {idx + 1}
                                            </span>

                                            {/* Touch-visible Remove Button */}
                                            <button
                                                type="button"
                                                onClick={() => removeFile(idx)}
                                                aria-label={`Remove media item ${idx + 1}`}
                                                className="absolute top-1.5 right-1.5 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-black/65 text-white hover:bg-red-700 transition-colors"
                                            >
                                                <X className="size-4" aria-hidden="true" />
                                            </button>

                                            {/* Reorder Controls */}
                                            {previews.length > 1 && (
                                                <div className="absolute bottom-1.5 inset-x-1.5 flex justify-between gap-1">
                                                    <button
                                                        type="button"
                                                        onClick={() => moveFile(idx, idx - 1)}
                                                        disabled={idx === 0}
                                                        aria-label={`Move item ${idx + 1} earlier`}
                                                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-black/65 text-white hover:bg-black/85 disabled:opacity-30 transition-colors"
                                                    >
                                                        <ChevronLeft className="size-4" aria-hidden="true" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => moveFile(idx, idx + 1)}
                                                        disabled={idx === previews.length - 1}
                                                        aria-label={`Move item ${idx + 1} later`}
                                                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-black/65 text-white hover:bg-black/85 disabled:opacity-30 transition-colors"
                                                    >
                                                        <ChevronRight className="size-4" aria-hidden="true" />
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    ))}

                                    {previews.length < MAX_MEDIA_COUNT && (
                                        <label className="aspect-square rounded-2xl border-2 border-dashed border-border-ui flex flex-col items-center justify-center gap-2 cursor-pointer hover:border-brand-primary hover:bg-brand-primary/5 transition-colors text-text-secondary hover:text-brand-primary p-3 text-center">
                                            <Plus className="size-7" aria-hidden="true" />
                                            <span className="text-xs font-bold">Add Media</span>
                                            <span className="text-xs text-text-tertiary">
                                                {previews.length}/{MAX_MEDIA_COUNT}
                                            </span>
                                            <input
                                                type="file"
                                                className="hidden"
                                                multiple
                                                accept={ALLOWED_ACCEPT}
                                                onChange={handleFileChange}
                                            />
                                        </label>
                                    )}
                                </div>
                                <p className="text-xs text-text-tertiary text-center">
                                    Max 30MB · JPEG, PNG, WEBP, GIF, MP4, MOV, WEBM
                                </p>
                            </div>
                        ) : (
                            <label className="flex-1 flex flex-col items-center justify-center gap-3 cursor-pointer rounded-2xl border-2 border-dashed border-border-ui hover:border-brand-primary hover:bg-brand-primary/5 transition-colors p-8 text-center">
                                <div className="size-16 bg-bg-surface rounded-2xl flex items-center justify-center shadow-sm border border-border-default">
                                    <ImageIcon className="size-8 text-text-accent" aria-hidden="true" />
                                </div>
                                <span className="text-sm font-bold text-text-primary">
                                    Click to upload photos or videos
                                </span>
                                <span className="text-xs text-text-secondary">
                                    Max 30MB · JPEG, PNG, WEBP, GIF, MP4, MOV, WEBM
                                </span>
                                <span className="text-xs text-text-tertiary">
                                    Up to {MAX_MEDIA_COUNT} items per post
                                </span>
                                <input
                                    type="file"
                                    className="hidden"
                                    multiple
                                    accept={ALLOWED_ACCEPT}
                                    onChange={handleFileChange}
                                />
                            </label>
                        )}
                    </div>

                    {/* Caption & Metadata Area */}
                    <div className="w-full md:w-[340px] flex flex-col">
                        <div className="p-5 border-b border-border-default space-y-4">
                            <div className="flex items-center gap-3">
                                <UserAvatar
                                    src={user?.avatar_url || user?.profile_image}
                                    name={userDisplayName}
                                    alt={`${userDisplayName} avatar`}
                                    size={40}
                                />
                                <p className="font-display font-bold text-text-primary truncate">
                                    @{user?.username || 'you'}
                                </p>
                            </div>

                            <div>
                                <label htmlFor="post-caption" className="sr-only">
                                    Post caption
                                </label>
                                <textarea
                                    id="post-caption"
                                    placeholder="What's on your mind?"
                                    value={caption}
                                    maxLength={MAX_CAPTION_LENGTH}
                                    onChange={(e) => setCaption(e.target.value)}
                                    className="w-full h-48 md:h-44 bg-transparent border-none outline-none resize-none text-base font-body text-text-primary placeholder:text-text-tertiary"
                                />
                                <div className="flex justify-end mt-2">
                                    <span
                                        className={`text-xs font-medium tabular-nums ${
                                            caption.length >= MAX_CAPTION_LENGTH - 100
                                                ? 'text-red-700 dark:text-red-400'
                                                : 'text-text-tertiary'
                                        }`}
                                    >
                                        {caption.length}/{MAX_CAPTION_LENGTH}
                                    </span>
                                </div>
                            </div>
                        </div>

                        {/* Location Row (no nested interactive elements) */}
                        <div className="p-3">
                            <div
                                className={`flex items-center rounded-xl transition-colors ${
                                    selectedLocation ? 'bg-brand-primary/10' : 'hover:bg-bg-muted'
                                }`}
                            >
                                <button
                                    type="button"
                                    onClick={() => setIsLocationModalOpen(true)}
                                    className={`flex-1 min-h-[44px] flex items-center gap-3 px-3 text-sm font-medium text-left ${
                                        selectedLocation ? 'text-text-accent font-semibold' : 'text-text-secondary'
                                    }`}
                                >
                                    <MapPin className="size-5 shrink-0" aria-hidden="true" />
                                    <span className="truncate">
                                        {selectedLocation ? selectedLocation.name : 'Add Location'}
                                    </span>
                                </button>
                                {selectedLocation && (
                                    <button
                                        type="button"
                                        onClick={() => setSelectedLocation(null)}
                                        aria-label="Remove selected location"
                                        className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-text-secondary hover:bg-bg-base/60 hover:text-text-primary transition-colors"
                                    >
                                        <X className="size-4" aria-hidden="true" />
                                    </button>
                                )}
                            </div>
                        </div>

                        <div className="mt-auto p-5 text-xs text-text-tertiary border-t border-border-default">
                            Your post will be shared with your followers and may appear on Explore if your account is public.
                        </div>
                    </div>
                </div>
            </div>

            {/* Location Picker Dialog */}
            <Dialog
                open={isLocationModalOpen}
                onClose={() => {
                    setIsLocationModalOpen(false);
                    setIsCustomLocationMode(false);
                }}
                title={isCustomLocationMode ? 'Add Custom Place' : 'Add Location'}
                className="max-w-md"
            >
                {!isCustomLocationMode ? (
                    <div className="space-y-4">
                        <div className="relative">
                            <Search
                                className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-text-tertiary pointer-events-none"
                                aria-hidden="true"
                            />
                            <label htmlFor="location-search" className="sr-only">
                                Search places
                            </label>
                            <input
                                id="location-search"
                                type="search"
                                placeholder="Search places…"
                                value={locationQuery}
                                onChange={(e) => setLocationQuery(e.target.value)}
                                className="w-full min-h-[44px] pl-10 pr-10 py-2.5 bg-bg-base rounded-xl border border-border-default focus:border-border-accent outline-none text-sm text-text-primary"
                            />
                            {isSearchingLocation && (
                                <Loader2
                                    className="absolute right-3.5 top-1/2 -translate-y-1/2 size-4 animate-spin text-brand-primary"
                                    aria-hidden="true"
                                />
                            )}
                        </div>

                        {!locationQuery && (
                            <button
                                type="button"
                                onClick={handleGetCurrentLocation}
                                disabled={isSearchingLocation}
                                className="w-full min-h-[48px] flex items-center gap-3 p-3 hover:bg-bg-muted rounded-xl transition-colors text-left"
                            >
                                <span className="p-2 bg-brand-primary/10 rounded-full text-brand-primary">
                                    <MapPin className="size-4" aria-hidden="true" />
                                </span>
                                <div>
                                    <p className="font-bold text-sm text-brand-primary">Use my current location</p>
                                    {userCoords && (
                                        <p className="text-xs text-text-secondary">Coordinates detected</p>
                                    )}
                                </div>
                            </button>
                        )}

                        {!locationQuery && recentLocations.length > 0 && (
                            <div className="space-y-1">
                                <h3 className="text-xs font-bold text-text-tertiary uppercase tracking-wider px-2">
                                    Recent
                                </h3>
                                {recentLocations.map((place) => (
                                    <button
                                        key={getId(place) || place.name}
                                        type="button"
                                        onClick={() => handleSelectLocation(place)}
                                        className="w-full min-h-[48px] flex items-center gap-3 p-3 hover:bg-bg-muted rounded-xl transition-colors text-left"
                                    >
                                        <MapPin className="size-4 text-text-tertiary shrink-0" aria-hidden="true" />
                                        <div className="min-w-0">
                                            <p className="font-bold text-sm text-text-primary truncate">{place.name}</p>
                                            {place.address && (
                                                <p className="text-xs text-text-secondary truncate">{place.address}</p>
                                            )}
                                        </div>
                                    </button>
                                ))}
                            </div>
                        )}

                        {locationQuery.trim().length >= 2 && (
                            <div className="space-y-1 max-h-60 overflow-y-auto custom-scrollbar">
                                {locationResults.length > 0 ? (
                                    locationResults.map((place) => (
                                        <button
                                            key={getId(place) || place.name}
                                            type="button"
                                            onClick={() => handleSelectLocation(place)}
                                            className="w-full min-h-[48px] flex items-center gap-3 p-3 hover:bg-bg-muted rounded-xl transition-colors text-left"
                                        >
                                            <MapPin className="size-4 text-text-tertiary shrink-0" aria-hidden="true" />
                                            <div className="min-w-0">
                                                <p className="font-bold text-sm text-text-primary truncate">{place.name}</p>
                                                {place.address && (
                                                    <p className="text-xs text-text-secondary truncate">{place.address}</p>
                                                )}
                                            </div>
                                        </button>
                                    ))
                                ) : (
                                    !isSearchingLocation && (
                                        <p className="text-center py-6 text-sm text-text-secondary">
                                            No places found.
                                        </p>
                                    )
                                )}
                            </div>
                        )}

                        <div className="pt-3 border-t border-border-default">
                            <button
                                type="button"
                                onClick={() => setIsCustomLocationMode(true)}
                                className="w-full min-h-[44px] rounded-xl border border-dashed border-border-ui text-xs font-bold text-text-secondary hover:text-brand-primary hover:border-brand-primary hover:bg-brand-primary/5 transition-colors"
                            >
                                Can&apos;t find it? Add Custom Location
                            </button>
                        </div>
                    </div>
                ) : (
                    <form onSubmit={handleCustomLocationSubmit} className="space-y-4">
                        <div>
                            <label htmlFor="custom-place-name" className="text-xs font-bold text-text-secondary mb-1.5 block">
                                Place Name
                            </label>
                            <input
                                id="custom-place-name"
                                type="text"
                                placeholder="e.g. Victoria Island Cafe"
                                value={customLocation.name}
                                onChange={(e) => setCustomLocation((p) => ({ ...p, name: e.target.value }))}
                                className="w-full min-h-[44px] px-3 bg-bg-base rounded-xl border border-border-default focus:border-border-accent outline-none text-sm text-text-primary"
                                required
                            />
                        </div>
                        <div>
                            <label htmlFor="custom-place-city" className="text-xs font-bold text-text-secondary mb-1.5 block">
                                City (optional)
                            </label>
                            <input
                                id="custom-place-city"
                                type="text"
                                value={customLocation.city}
                                onChange={(e) => setCustomLocation((p) => ({ ...p, city: e.target.value }))}
                                className="w-full min-h-[44px] px-3 bg-bg-base rounded-xl border border-border-default focus:border-border-accent outline-none text-sm text-text-primary"
                            />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label htmlFor="custom-place-state" className="text-xs font-bold text-text-secondary mb-1.5 block">
                                    State (optional)
                                </label>
                                <input
                                    id="custom-place-state"
                                    type="text"
                                    value={customLocation.state}
                                    onChange={(e) => setCustomLocation((p) => ({ ...p, state: e.target.value }))}
                                    className="w-full min-h-[44px] px-3 bg-bg-base rounded-xl border border-border-default focus:border-border-accent outline-none text-sm text-text-primary"
                                />
                            </div>
                            <div>
                                <label htmlFor="custom-place-country" className="text-xs font-bold text-text-secondary mb-1.5 block">
                                    Country
                                </label>
                                <input
                                    id="custom-place-country"
                                    type="text"
                                    value={customLocation.country}
                                    onChange={(e) => setCustomLocation((p) => ({ ...p, country: e.target.value }))}
                                    className="w-full min-h-[44px] px-3 bg-bg-base rounded-xl border border-border-default focus:border-border-accent outline-none text-sm text-text-primary"
                                    required
                                />
                            </div>
                        </div>

                        <div className="flex gap-3 pt-2">
                            <button
                                type="button"
                                onClick={() => setIsCustomLocationMode(false)}
                                disabled={isCreatingLocation}
                                className="flex-1 min-h-[44px] rounded-xl border border-border-default text-sm font-bold text-text-primary hover:bg-bg-muted transition-colors disabled:opacity-60"
                            >
                                Back
                            </button>
                            <button
                                type="submit"
                                disabled={isCreatingLocation}
                                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-brand-primary text-sm font-bold text-on-brand hover:bg-primary-hover transition-colors disabled:opacity-60"
                            >
                                {isCreatingLocation ? (
                                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                                ) : (
                                    'Create Place'
                                )}
                            </button>
                        </div>
                    </form>
                )}
            </Dialog>
        </>
    );
};

export default CreatePost;
