"use client";
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import axios from '../api/axios';
import {
    AlertCircle,
    ArrowLeft,
    Camera,
    Download,
    Eye,
    EyeOff,
    Loader2,
    Save,
    Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import UserAvatar from '../components/UserAvatar';
import Dialog from '../components/ui/Dialog';
import SEO from '../components/SEO';
import { useToast } from '../components/ui/ToastProvider';
import { extractApiError } from '../utils/errors';

const ALLOWED_IMAGE_TYPES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
]);
const MAX_AVATAR_BYTES = 30 * 1024 * 1024; // 30MB

const EditProfile = () => {
    const router = useRouter();
    const { user, refreshUser, logout } = useAuth();
    const toast = useToast();

    const [formData, setFormData] = useState({
        username: '',
        email: '',
        first_name: '',
        middle_name: '',
        last_name: '',
        bio: '',
        avatar_url: '',
        is_private: false,
        is_email_notifications_enabled: true,
    });
    const [initialSnapshot, setInitialSnapshot] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [avatarFile, setAvatarFile] = useState(null);
    const [avatarPreview, setAvatarPreview] = useState(null);
    const previewUrlRef = useRef(null);

    const [showDiscardDialog, setShowDiscardDialog] = useState(false);

    // Data export & account deletion
    const [exporting, setExporting] = useState(false);
    const [showDeleteDialog, setShowDeleteDialog] = useState(false);
    const [deletePassword, setDeletePassword] = useState('');
    const [showDeletePassword, setShowDeletePassword] = useState(false);
    const [deleteError, setDeleteError] = useState('');
    const [deleting, setDeleting] = useState(false);

    useEffect(() => {
        let active = true;
        const fetchUserData = async () => {
            try {
                const res = await axios.get('/auth/users/me');
                if (!active) return;
                const loaded = {
                    username: res.data.username || '',
                    email: res.data.email || '',
                    first_name: res.data.first_name || '',
                    middle_name: res.data.middle_name || '',
                    last_name: res.data.last_name || '',
                    bio: res.data.bio || '',
                    avatar_url: res.data.avatar_url || '',
                    is_private: Boolean(res.data.is_private),
                    is_email_notifications_enabled:
                        res.data.is_email_notifications_enabled !== false,
                };
                setFormData(loaded);
                setInitialSnapshot(JSON.stringify(loaded));
            } catch (err) {
                if (!active) return;
                const msg = extractApiError(err, 'Failed to load profile settings.');
                setError(msg);
                toast.error(msg);
            } finally {
                if (active) setLoading(false);
            }
        };
        fetchUserData();
        return () => {
            active = false;
        };
    }, [toast]);

    // Revoke any object URL on unmount
    useEffect(() => {
        return () => {
            if (previewUrlRef.current) {
                URL.revokeObjectURL(previewUrlRef.current);
                previewUrlRef.current = null;
            }
        };
    }, []);

    const isDirty = useMemo(() => {
        if (!initialSnapshot) return false;
        return Boolean(avatarFile) || JSON.stringify(formData) !== initialSnapshot;
    }, [formData, initialSnapshot, avatarFile]);

    // Warn before closing tab with unsaved changes
    useEffect(() => {
        if (!isDirty) return;
        const handleBeforeUnload = (e) => {
            e.preventDefault();
            e.returnValue = '';
        };
        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [isDirty]);

    const handleFileChange = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
            const msg = 'Please select a JPG, PNG, WebP, or GIF image.';
            setError(msg);
            toast.error(msg);
            e.target.value = '';
            return;
        }
        if (file.size > MAX_AVATAR_BYTES) {
            const msg = 'Profile photo must be 30MB or smaller.';
            setError(msg);
            toast.error(msg);
            e.target.value = '';
            return;
        }

        if (previewUrlRef.current) {
            URL.revokeObjectURL(previewUrlRef.current);
        }
        const nextUrl = URL.createObjectURL(file);
        previewUrlRef.current = nextUrl;
        setAvatarFile(file);
        setAvatarPreview(nextUrl);
        setError('');
    };

    const handleBack = () => {
        if (isDirty) {
            setShowDiscardDialog(true);
        } else {
            router.back();
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');

        const firstName = formData.first_name.trim();
        const lastName = formData.last_name.trim();
        if (!firstName) {
            setError('First name cannot be blank.');
            return;
        }
        if (!lastName) {
            setError('Last name cannot be blank.');
            return;
        }

        setSaving(true);
        try {
            const updatePayload = {
                first_name: firstName,
                middle_name: formData.middle_name.trim() || null,
                last_name: lastName,
                bio: formData.bio,
                is_private: Boolean(formData.is_private),
                is_email_notifications_enabled: Boolean(
                    formData.is_email_notifications_enabled
                ),
            };

            if (avatarFile) {
                const uploadFormData = new FormData();
                uploadFormData.append('file', avatarFile);
                const uploadRes = await axios.post('/posts/upload/image', uploadFormData, {
                    headers: { 'Content-Type': 'multipart/form-data' },
                });
                const uploadedUrl = uploadRes.data?.url || uploadRes.data?.view_link;
                if (uploadedUrl) {
                    updatePayload.avatar_url = uploadedUrl;
                }
            }

            await axios.put('/auth/users/me', updatePayload);
            const updatedUser = await refreshUser();

            if (previewUrlRef.current) {
                URL.revokeObjectURL(previewUrlRef.current);
                previewUrlRef.current = null;
            }
            setAvatarFile(null);
            setAvatarPreview(null);
            setInitialSnapshot(
                JSON.stringify({
                    ...formData,
                    first_name: firstName,
                    last_name: lastName,
                    middle_name: formData.middle_name.trim(),
                    avatar_url: updatePayload.avatar_url || formData.avatar_url,
                })
            );

            toast.success('Profile updated successfully.');
            const targetUsername =
                updatedUser?.username || formData.username || user?.username;
            router.push(targetUsername ? `/profile/${targetUsername}` : '/profile');
        } catch (err) {
            const msg = extractApiError(err, 'Failed to update profile.');
            setError(msg);
            toast.error(msg);
        } finally {
            setSaving(false);
        }
    };

    const handleExportData = async () => {
        setExporting(true);
        try {
            const res = await axios.get('/auth/users/me/export', {
                responseType: 'blob',
            });
            const blobUrl = URL.createObjectURL(res.data);
            const link = document.createElement('a');
            link.href = blobUrl;
            link.download = 'aura-data-export.json';
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
            toast.success('Your data export download has started.');
        } catch (err) {
            toast.error(extractApiError(err, 'Failed to export your data.'));
        } finally {
            setExporting(false);
        }
    };

    const handleDeleteAccount = async (e) => {
        e.preventDefault();
        setDeleteError('');
        if (!deletePassword) {
            setDeleteError('Please enter your password to confirm account deletion.');
            return;
        }
        setDeleting(true);
        try {
            await axios.delete('/auth/users/me', {
                data: { password: deletePassword },
            });
            setShowDeleteDialog(false);
            await logout();
            toast.success('Your account has been permanently deleted.');
            router.replace('/login');
        } catch (err) {
            setDeleteError(
                extractApiError(err, 'Could not delete account. Please check your password.')
            );
        } finally {
            setDeleting(false);
        }
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center min-h-[50vh]">
                <Loader2 className="size-8 text-brand-primary animate-spin" aria-label="Loading profile editor" />
            </div>
        );
    }

    const displayName =
        [formData.first_name, formData.last_name].filter(Boolean).join(' ') ||
        formData.username;

    return (
        <div className="max-w-2xl mx-auto animate-in fade-in duration-500 space-y-6">
            <SEO title="Edit Profile" description="Update your Aura profile and privacy preferences." />

            <div className="flex items-center gap-3">
                <button
                    type="button"
                    onClick={handleBack}
                    aria-label="Go back"
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center hover:bg-bg-muted rounded-full transition-colors text-text-primary"
                >
                    <ArrowLeft className="size-6" aria-hidden="true" />
                </button>
                <h1 className="text-2xl font-display font-bold text-text-primary">
                    Edit Profile
                </h1>
                {isDirty && (
                    <span className="ml-auto text-xs font-semibold px-2.5 py-1 rounded-full bg-bg-subtle text-text-accent border border-border-default">
                        Unsaved changes
                    </span>
                )}
            </div>

            <div className="bg-bg-surface border border-border-default rounded-3xl p-6 sm:p-8 shadow-sm">
                {error && (
                    <div
                        role="alert"
                        className="mb-6 p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 flex items-start gap-3 text-red-900 dark:text-red-200 text-sm"
                    >
                        <AlertCircle className="size-5 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{error}</span>
                    </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-6">
                    {/* Avatar Picker */}
                    <div className="flex flex-col items-center mb-4">
                        <div className="relative">
                            <UserAvatar
                                src={avatarPreview || formData.avatar_url}
                                name={displayName}
                                alt={displayName}
                                size={128}
                                className="border-4 border-bg-base shadow-xl"
                            />
                            <label
                                htmlFor="avatar-upload"
                                aria-label="Change profile photo"
                                className="absolute -bottom-1 -right-1 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-brand-primary hover:bg-primary-hover text-on-brand border-2 border-bg-surface shadow-lg cursor-pointer transition-colors"
                            >
                                <Camera className="size-5" aria-hidden="true" />
                                <input
                                    id="avatar-upload"
                                    type="file"
                                    className="sr-only"
                                    accept="image/jpeg,image/png,image/webp,image/gif"
                                    onChange={handleFileChange}
                                />
                            </label>
                        </div>
                        <p className="text-xs text-text-secondary mt-3 text-center">
                            JPG, PNG, WebP, or GIF up to 30MB. Displayed in a 1:1 circle crop.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                            <label
                                htmlFor="edit-username"
                                className="block text-xs font-bold text-text-secondary uppercase tracking-wider"
                            >
                                Username
                            </label>
                            <input
                                id="edit-username"
                                type="text"
                                value={formData.username}
                                disabled
                                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-bg-muted border border-border-default text-text-secondary cursor-not-allowed text-sm"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <label
                                htmlFor="edit-email"
                                className="block text-xs font-bold text-text-secondary uppercase tracking-wider"
                            >
                                Email
                            </label>
                            <input
                                id="edit-email"
                                type="email"
                                value={formData.email}
                                disabled
                                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-bg-muted border border-border-default text-text-secondary cursor-not-allowed text-sm"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="space-y-1.5">
                            <label
                                htmlFor="edit-first-name"
                                className="block text-xs font-bold text-text-secondary uppercase tracking-wider"
                            >
                                First Name *
                            </label>
                            <input
                                id="edit-first-name"
                                type="text"
                                required
                                value={formData.first_name}
                                onChange={(e) =>
                                    setFormData((prev) => ({ ...prev, first_name: e.target.value }))
                                }
                                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-bg-base border border-border-ui focus:border-brand-primary focus:ring-2 focus:ring-brand-primary outline-none transition-colors text-text-primary text-sm"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label
                                htmlFor="edit-middle-name"
                                className="block text-xs font-bold text-text-secondary uppercase tracking-wider"
                            >
                                Middle Name
                            </label>
                            <input
                                id="edit-middle-name"
                                type="text"
                                maxLength={50}
                                value={formData.middle_name}
                                onChange={(e) =>
                                    setFormData((prev) => ({ ...prev, middle_name: e.target.value }))
                                }
                                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-bg-base border border-border-ui focus:border-brand-primary focus:ring-2 focus:ring-brand-primary outline-none transition-colors text-text-primary text-sm"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label
                                htmlFor="edit-last-name"
                                className="block text-xs font-bold text-text-secondary uppercase tracking-wider"
                            >
                                Last Name *
                            </label>
                            <input
                                id="edit-last-name"
                                type="text"
                                required
                                value={formData.last_name}
                                onChange={(e) =>
                                    setFormData((prev) => ({ ...prev, last_name: e.target.value }))
                                }
                                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-bg-base border border-border-ui focus:border-brand-primary focus:ring-2 focus:ring-brand-primary outline-none transition-colors text-text-primary text-sm"
                            />
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                            <label
                                htmlFor="edit-bio"
                                className="block text-xs font-bold text-text-secondary uppercase tracking-wider"
                            >
                                Bio
                            </label>
                            <span className="text-xs text-text-tertiary">
                                {formData.bio.length}/500
                            </span>
                        </div>
                        <textarea
                            id="edit-bio"
                            rows={4}
                            maxLength={500}
                            value={formData.bio}
                            onChange={(e) =>
                                setFormData((prev) => ({ ...prev, bio: e.target.value }))
                            }
                            className="w-full px-4 py-3 rounded-xl bg-bg-base border border-border-ui focus:border-brand-primary focus:ring-2 focus:ring-brand-primary outline-none transition-colors text-text-primary placeholder:text-text-tertiary resize-none text-sm"
                            placeholder="Tell us about yourself..."
                        />
                    </div>

                    {/* Privacy & Notification Toggles */}
                    <div className="space-y-3">
                        <label
                            htmlFor="is_private"
                            className="flex items-start gap-3.5 p-4 bg-bg-subtle/60 rounded-2xl border border-border-default cursor-pointer select-none"
                        >
                            <input
                                type="checkbox"
                                id="is_private"
                                checked={formData.is_private}
                                onChange={(e) =>
                                    setFormData((prev) => ({ ...prev, is_private: e.target.checked }))
                                }
                                className="mt-0.5 size-5 shrink-0 rounded border-border-ui accent-brand-primary"
                            />
                            <span className="block">
                                <span className="block text-sm font-bold text-text-primary">
                                    Private Account
                                </span>
                                <span className="block text-xs text-text-secondary mt-0.5 leading-relaxed">
                                    When enabled, only followers you approve can view your posts, stories, and media. Existing followers stay approved.
                                </span>
                            </span>
                        </label>

                        <label
                            htmlFor="is_email_notifications_enabled"
                            className="flex items-start gap-3.5 p-4 bg-bg-subtle/60 rounded-2xl border border-border-default cursor-pointer select-none"
                        >
                            <input
                                type="checkbox"
                                id="is_email_notifications_enabled"
                                checked={formData.is_email_notifications_enabled}
                                onChange={(e) =>
                                    setFormData((prev) => ({
                                        ...prev,
                                        is_email_notifications_enabled: e.target.checked,
                                    }))
                                }
                                className="mt-0.5 size-5 shrink-0 rounded border-border-ui accent-brand-primary"
                            />
                            <span className="block">
                                <span className="block text-sm font-bold text-text-primary">
                                    Email Notifications
                                </span>
                                <span className="block text-xs text-text-secondary mt-0.5 leading-relaxed">
                                    Receive email alerts for important account activity and updates. Security emails (verification, password resets) are always sent.
                                </span>
                            </span>
                        </label>
                    </div>

                    <div className="pt-2">
                        <button
                            type="submit"
                            disabled={saving}
                            className="w-full min-h-[48px] py-3 bg-brand-primary hover:bg-primary-hover text-on-brand font-bold rounded-xl transition-colors shadow-md flex items-center justify-center gap-2 disabled:opacity-60"
                        >
                            {saving ? (
                                <>
                                    <Loader2 className="size-5 animate-spin" aria-hidden="true" />
                                    <span>Saving changes...</span>
                                </>
                            ) : (
                                <>
                                    <Save className="size-5" aria-hidden="true" />
                                    <span>Save Changes</span>
                                </>
                            )}
                        </button>
                    </div>
                </form>
            </div>

            {/* Data & Account Controls */}
            <section
                aria-labelledby="data-privacy-heading"
                className="bg-bg-surface border border-border-default rounded-3xl p-6 sm:p-8 shadow-sm space-y-5"
            >
                <div>
                    <h2
                        id="data-privacy-heading"
                        className="text-lg font-display font-bold text-text-primary"
                    >
                        Data &amp; Privacy
                    </h2>
                    <p className="text-xs sm:text-sm text-text-secondary mt-1">
                        Download a copy of your Aura data or permanently delete your account.
                    </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                    <button
                        type="button"
                        onClick={handleExportData}
                        disabled={exporting}
                        className="flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-bg-subtle hover:bg-bg-muted border border-border-default text-text-primary font-semibold text-sm transition-colors disabled:opacity-60"
                    >
                        {exporting ? (
                            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                        ) : (
                            <Download className="size-4" aria-hidden="true" />
                        )}
                        Download My Data
                    </button>

                    <button
                        type="button"
                        onClick={() => {
                            setDeletePassword('');
                            setDeleteError('');
                            setShowDeleteDialog(true);
                        }}
                        className="flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-red-800 hover:bg-red-900 text-white font-semibold text-sm transition-colors"
                    >
                        <Trash2 className="size-4" aria-hidden="true" />
                        Delete Account
                    </button>
                </div>
            </section>

            {/* Unsaved Changes Confirmation Dialog */}
            <Dialog
                open={showDiscardDialog}
                onClose={() => setShowDiscardDialog(false)}
                title="Discard unsaved changes?"
                description="You have edits that haven't been saved yet. If you leave now, they will be lost."
                className="max-w-md"
            >
                <div className="flex gap-3 justify-end">
                    <button
                        type="button"
                        onClick={() => setShowDiscardDialog(false)}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-bg-subtle hover:bg-bg-muted border border-border-default text-text-primary text-sm font-semibold transition-colors"
                    >
                        Keep Editing
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setShowDiscardDialog(false);
                            router.back();
                        }}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-red-800 hover:bg-red-900 text-white text-sm font-semibold transition-colors"
                    >
                        Discard
                    </button>
                </div>
            </Dialog>

            {/* Delete Account Dialog */}
            <Dialog
                open={showDeleteDialog}
                onClose={() => {
                    if (!deleting) setShowDeleteDialog(false);
                }}
                title="Delete your account?"
                description="This action permanently deletes your profile, posts, messages, and connections. It cannot be undone."
                className="max-w-md"
            >
                <form onSubmit={handleDeleteAccount} className="space-y-4">
                    {deleteError && (
                        <div
                            id="delete-account-error"
                            role="alert"
                            className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-900 dark:text-red-200 text-sm"
                        >
                            {deleteError}
                        </div>
                    )}

                    <div className="space-y-1.5">
                        <label
                            htmlFor="delete-confirm-password"
                            className="block text-xs font-semibold text-text-secondary"
                        >
                            Confirm with your password
                        </label>
                        <div className="relative">
                            <input
                                id="delete-confirm-password"
                                type={showDeletePassword ? 'text' : 'password'}
                                autoComplete="current-password"
                                required
                                value={deletePassword}
                                onChange={(e) => setDeletePassword(e.target.value)}
                                aria-invalid={Boolean(deleteError)}
                                aria-describedby={deleteError ? 'delete-account-error' : undefined}
                                placeholder="Enter your password"
                                className="w-full min-h-[46px] pl-4 pr-12 py-2.5 rounded-xl bg-bg-base border border-border-ui text-text-primary placeholder:text-text-tertiary text-sm focus:ring-2 focus:ring-red-700 focus:outline-none"
                            />
                            <button
                                type="button"
                                onClick={() => setShowDeletePassword((prev) => !prev)}
                                aria-label={showDeletePassword ? 'Hide password' : 'Show password'}
                                className="absolute right-0 top-1/2 -translate-y-1/2 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-text-secondary hover:text-text-primary"
                            >
                                {showDeletePassword ? (
                                    <EyeOff className="size-4" aria-hidden="true" />
                                ) : (
                                    <Eye className="size-4" aria-hidden="true" />
                                )}
                            </button>
                        </div>
                    </div>

                    <div className="flex gap-3 justify-end pt-1">
                        <button
                            type="button"
                            disabled={deleting}
                            onClick={() => setShowDeleteDialog(false)}
                            className="min-h-[44px] px-4 py-2 rounded-xl bg-bg-subtle hover:bg-bg-muted border border-border-default text-text-primary text-sm font-semibold transition-colors disabled:opacity-60"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={deleting}
                            className="min-h-[44px] px-5 py-2 rounded-xl bg-red-800 hover:bg-red-900 text-white text-sm font-bold transition-colors flex items-center gap-2 disabled:opacity-60"
                        >
                            {deleting ? (
                                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                            ) : (
                                <Trash2 className="size-4" aria-hidden="true" />
                            )}
                            Delete Forever
                        </button>
                    </div>
                </form>
            </Dialog>
        </div>
    );
};

export default EditProfile;