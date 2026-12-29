"use client";
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import axios from '../api/axios';
import SEO from '../components/SEO';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../components/ui/ToastProvider';
import { extractApiError } from '../utils/errors';
import { AlertCircle, CheckCircle, Eye, EyeOff, Loader2, Lock, Moon, Sun } from 'lucide-react';

function getPasswordStrength(value) {
    if (!value) return { label: '', color: 'bg-border-default', score: 0 };
    let score = 0;
    if (value.length >= 8) score += 1;
    if (value.length >= 12) score += 1;
    if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score += 1;
    if (/\d/.test(value) || /[^A-Za-z0-9]/.test(value)) score += 1;
    if (score <= 1) return { label: 'Weak — add length, numbers, or mixed case', color: 'bg-red-600', score: 1 };
    if (score === 2) return { label: 'Fair', color: 'bg-amber-600', score: 2 };
    if (score === 3) return { label: 'Good', color: 'bg-emerald-600', score: 3 };
    return { label: 'Strong', color: 'bg-emerald-700', score: 4 };
}

const ResetPasswordConfirm = () => {
    const searchParams = useSearchParams();
    const { isDarkMode, toggleTheme } = useTheme();
    const toast = useToast();

    const [email, setEmail] = useState('');
    const [token, setToken] = useState('');
    const [linkParsed, setLinkParsed] = useState(false);

    const [passwords, setPasswords] = useState({ new_password: '', confirm_password: '' });
    const [showNewPassword, setShowNewPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [success, setSuccess] = useState(false);
    const [error, setError] = useState('');

    // Parse email and token from URL fragment (#email=...&token=...) first, then searchParams fallback
    useEffect(() => {
        let parsedEmail = '';
        let parsedToken = '';

        if (typeof window !== 'undefined' && window.location.hash) {
            const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
            parsedEmail = hashParams.get('email') || '';
            parsedToken = hashParams.get('token') || '';
        }

        if (!parsedEmail) {
            parsedEmail = searchParams?.get('email') || '';
        }
        if (!parsedToken) {
            parsedToken = searchParams?.get('token') || '';
        }

        setEmail(parsedEmail.trim());
        setToken(parsedToken.trim());
        setLinkParsed(true);

        if (!parsedEmail.trim() || !parsedToken.trim()) {
            setError('This password reset link is invalid or missing required details.');
        } else {
            setError('');
        }
    }, [searchParams]);

    const strength = getPasswordStrength(passwords.new_password);
    const hasValidLink = Boolean(email && token);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');

        if (!hasValidLink) {
            setError('This password reset link is invalid. Please request a new one.');
            return;
        }
        if (passwords.new_password.length < 8) {
            setError('Password must be at least 8 characters long.');
            return;
        }
        if (passwords.new_password !== passwords.confirm_password) {
            setError("Passwords don't match.");
            return;
        }

        setLoading(true);
        try {
            await axios.post('/auth/users/password_reset/confirm', {
                email,
                token,
                new_password: passwords.new_password,
            });
            setSuccess(true);
            toast.success('Your password has been updated.');
        } catch (err) {
            const msg = extractApiError(err, 'Failed to reset password. The link may have expired.');
            setError(msg);
            toast.error(msg);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen flex items-center justify-center bg-bg-base p-4 font-body text-text-primary transition-colors duration-300">
            <SEO
                title="Reset Password"
                description="Securely reset your Aura password and get back to connecting with your friends."
            />

            <button
                type="button"
                onClick={toggleTheme}
                aria-label={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                className="fixed top-4 right-4 z-40 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-bg-surface text-text-primary shadow-md hover:bg-bg-subtle transition-colors border border-border-default"
            >
                {isDarkMode ? (
                    <Sun className="size-5" aria-hidden="true" />
                ) : (
                    <Moon className="size-5" aria-hidden="true" />
                )}
            </button>

            <div className="max-w-md w-full bg-bg-surface border border-border-default rounded-3xl shadow-2xl p-6 sm:p-8">
                <div className="flex items-center gap-2.5 mb-6">
                    <div className="size-9 rounded-xl bg-brand-primary text-on-brand flex items-center justify-center font-display font-black text-lg">
                        A
                    </div>
                    <span className="font-display font-black text-xl tracking-tight bg-gradient-to-r from-brand-primary to-brand-mid bg-clip-text text-transparent">
                        AURA
                    </span>
                </div>

                {success ? (
                    <div className="text-center py-4">
                        <div className="size-16 bg-emerald-100 dark:bg-emerald-950/50 rounded-full flex items-center justify-center mx-auto mb-5 text-emerald-700 dark:text-emerald-400">
                            <CheckCircle className="size-9" aria-hidden="true" />
                        </div>
                        <h1 className="text-2xl font-display font-bold text-text-primary mb-2">
                            Password Reset
                        </h1>
                        <p className="text-text-secondary text-sm leading-relaxed mb-7">
                            Your password has been successfully updated. You can now log in with your new password.
                        </p>
                        <Link
                            href="/login"
                            className="inline-flex w-full min-h-[48px] items-center justify-center rounded-xl bg-brand-primary hover:bg-primary-hover text-on-brand font-bold transition-colors shadow-md"
                        >
                            Go to Login
                        </Link>
                    </div>
                ) : (
                    <>
                        <h1 className="text-3xl font-display font-bold text-text-primary mb-2">
                            New Password
                        </h1>
                        <p className="text-text-secondary mb-6 text-sm">
                            Create a strong new password for your Aura account.
                        </p>

                        {error && (
                            <div
                                id="reset-error"
                                role="alert"
                                className="mb-5 p-4 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-900 dark:text-red-200 text-sm rounded-xl flex items-start gap-2.5"
                            >
                                <AlertCircle className="size-5 shrink-0 mt-0.5" aria-hidden="true" />
                                <div className="space-y-1.5">
                                    <p>{error}</p>
                                    {linkParsed && !hasValidLink && (
                                        <p className="text-xs">
                                            <Link href="/forgot-password" className="font-bold underline">
                                                Request a new reset link
                                            </Link>
                                            {' · '}
                                            <Link href="/login" className="font-semibold underline">
                                                Back to Login
                                            </Link>
                                        </p>
                                    )}
                                </div>
                            </div>
                        )}

                        <form onSubmit={handleSubmit} className="space-y-5">
                            <div className="space-y-1.5">
                                <label
                                    htmlFor="new_password"
                                    className="block text-xs font-semibold text-text-secondary"
                                >
                                    New Password
                                </label>
                                <div className="relative">
                                    <Lock
                                        className="absolute left-3.5 top-1/2 -translate-y-1/2 size-5 text-text-tertiary pointer-events-none"
                                        aria-hidden="true"
                                    />
                                    <input
                                        id="new_password"
                                        name="new_password"
                                        type={showNewPassword ? 'text' : 'password'}
                                        autoComplete="new-password"
                                        required
                                        minLength={8}
                                        value={passwords.new_password}
                                        onChange={(e) =>
                                            setPasswords((prev) => ({ ...prev, new_password: e.target.value }))
                                        }
                                        aria-invalid={Boolean(error)}
                                        aria-describedby="new-password-hint"
                                        className="w-full min-h-[48px] pl-11 pr-12 py-3 bg-bg-base border border-border-ui rounded-xl focus:ring-2 focus:ring-brand-primary focus:border-brand-primary outline-none transition-colors text-text-primary placeholder:text-text-tertiary text-sm"
                                        placeholder="At least 8 characters"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowNewPassword((prev) => !prev)}
                                        aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                                        className="absolute right-0 top-1/2 -translate-y-1/2 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-text-secondary hover:text-brand-primary"
                                    >
                                        {showNewPassword ? (
                                            <EyeOff className="size-5" aria-hidden="true" />
                                        ) : (
                                            <Eye className="size-5" aria-hidden="true" />
                                        )}
                                    </button>
                                </div>
                                <div id="new-password-hint" className="space-y-1.5 pt-0.5">
                                    {passwords.new_password ? (
                                        <>
                                            <div className="flex gap-1" aria-hidden="true">
                                                {[1, 2, 3, 4].map((level) => (
                                                    <span
                                                        key={level}
                                                        className={`h-1 flex-1 rounded-full transition-colors ${
                                                            strength.score >= level
                                                                ? strength.color
                                                                : 'bg-border-default'
                                                        }`}
                                                    />
                                                ))}
                                            </div>
                                            <p className="text-xs text-text-secondary">{strength.label}</p>
                                        </>
                                    ) : (
                                        <p className="text-xs text-text-tertiary">
                                            Must be at least 8 characters.
                                        </p>
                                    )}
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <label
                                    htmlFor="confirm_password"
                                    className="block text-xs font-semibold text-text-secondary"
                                >
                                    Confirm Password
                                </label>
                                <div className="relative">
                                    <Lock
                                        className="absolute left-3.5 top-1/2 -translate-y-1/2 size-5 text-text-tertiary pointer-events-none"
                                        aria-hidden="true"
                                    />
                                    <input
                                        id="confirm_password"
                                        name="confirm_password"
                                        type={showConfirmPassword ? 'text' : 'password'}
                                        autoComplete="new-password"
                                        required
                                        minLength={8}
                                        value={passwords.confirm_password}
                                        onChange={(e) =>
                                            setPasswords((prev) => ({
                                                ...prev,
                                                confirm_password: e.target.value,
                                            }))
                                        }
                                        aria-invalid={Boolean(
                                            error ||
                                                (passwords.confirm_password &&
                                                    passwords.confirm_password !== passwords.new_password)
                                        )}
                                        aria-describedby={error ? 'reset-error' : undefined}
                                        className="w-full min-h-[48px] pl-11 pr-12 py-3 bg-bg-base border border-border-ui rounded-xl focus:ring-2 focus:ring-brand-primary focus:border-brand-primary outline-none transition-colors text-text-primary placeholder:text-text-tertiary text-sm"
                                        placeholder="Re-enter your new password"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                                        aria-label={
                                            showConfirmPassword ? 'Hide confirmed password' : 'Show confirmed password'
                                        }
                                        className="absolute right-0 top-1/2 -translate-y-1/2 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-text-secondary hover:text-brand-primary"
                                    >
                                        {showConfirmPassword ? (
                                            <EyeOff className="size-5" aria-hidden="true" />
                                        ) : (
                                            <Eye className="size-5" aria-hidden="true" />
                                        )}
                                    </button>
                                </div>
                            </div>

                            <button
                                type="submit"
                                disabled={loading || !linkParsed || !hasValidLink}
                                className="w-full min-h-[48px] py-3 bg-brand-primary hover:bg-primary-hover text-on-brand rounded-xl font-bold shadow-md transition-colors disabled:opacity-60 disabled:cursor-not-allowed flex justify-center items-center gap-2"
                            >
                                {loading ? (
                                    <>
                                        <Loader2 className="animate-spin size-5" aria-hidden="true" />
                                        <span>Updating password...</span>
                                    </>
                                ) : (
                                    'Reset Password'
                                )}
                            </button>
                        </form>

                        <div className="mt-6 pt-5 border-t border-border-default text-center text-xs text-text-secondary">
                            <Link href="/forgot-password" className="font-semibold text-text-accent hover:underline">
                                Request a new link
                            </Link>
                            {' · '}
                            <Link href="/login" className="font-semibold hover:underline">
                                Back to Login
                            </Link>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
};

export default ResetPasswordConfirm;