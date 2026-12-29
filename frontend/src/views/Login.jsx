"use client";
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import axios from '../api/axios';
import SEO from '../components/SEO';
import Dialog from '../components/ui/Dialog';
import { useToast } from '../components/ui/ToastProvider';
import { extractApiError } from '../utils/errors';
import {
    AlertCircle,
    CheckCircle,
    Edit2,
    Eye,
    EyeOff,
    Loader2,
    Mail,
    Moon,
    Sun,
    User,
} from 'lucide-react';

function AuthBrandPanel({ headline, subtitle }) {
    return (
        <div className="hidden md:flex md:w-5/12 relative bg-gradient-to-br from-[#4E140E] via-[#7A1C14] to-[#2A0A08] overflow-hidden flex-col justify-between p-10 text-white">
            <img
                src="/media/auth-ambient.svg"
                alt=""
                aria-hidden="true"
                className="absolute inset-0 w-full h-full object-cover opacity-55"
            />
            <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#1A0A08]/90 via-[#4E140E]/55 to-[#7A1C14]/40"
            />
            <div className="relative z-10 flex items-center gap-3">
                <div className="size-10 rounded-2xl bg-accent-gold text-on-gold flex items-center justify-center font-display font-black text-xl shadow-lg">
                    A
                </div>
                <span className="font-display font-black text-2xl tracking-tight text-white">
                    AURA
                </span>
            </div>
            <div className="relative z-10 space-y-3">
                <p className="font-display text-3xl font-bold leading-tight text-white">
                    {headline}
                </p>
                <p className="text-sm text-[#FDF0CC]/90 leading-relaxed max-w-xs">
                    {subtitle}
                </p>
            </div>
            <div className="relative z-10 text-xs text-[#F0C8A8]/85">
                Warm conversations. Real moments.
            </div>
        </div>
    );
}

const Login = () => {
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [rememberMe, setRememberMe] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [shake, setShake] = useState(false);
    const [notice, setNotice] = useState('');

    // Email verification recovery modal state
    const [unverifiedEmail, setUnverifiedEmail] = useState(null);
    const [showUpdateEmail, setShowUpdateEmail] = useState(false);
    const [newEmail, setNewEmail] = useState('');
    const [updatePassword, setUpdatePassword] = useState('');
    const [showUpdatePassword, setShowUpdatePassword] = useState(false);
    const [verifyError, setVerifyError] = useState('');
    const [verifySuccess, setVerifySuccess] = useState('');
    const [verifyLoading, setVerifyLoading] = useState(false);

    const router = useRouter();
    const searchParams = useSearchParams();
    const { login } = useAuth();
    const { isDarkMode, toggleTheme } = useTheme();
    const toast = useToast();

    useEffect(() => {
        if (searchParams?.get('verified') === 'true') {
            setNotice('Your email has been verified. You can now log in.');
            toast.success('Account verified! You can now log in.');
            router.replace('/login');
        } else if (searchParams?.get('email_changed') === 'true') {
            setNotice('Your email address has been updated. Please log in with your new email.');
            toast.success('Email updated! Please log in.');
            router.replace('/login');
        }
    }, [searchParams, router, toast]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setNotice('');
        setVerifyError('');
        setVerifySuccess('');
        setLoading(true);

        try {
            const params = new URLSearchParams();
            params.append('username', username.trim());
            params.append('password', password);

            const response = await axios.post('/auth/users/login', params, {
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                },
            });

            if (response.data?.access_token) {
                const { access_token, refresh_token } = response.data;
                await login(access_token, refresh_token, rememberMe);
                router.push('/');
            } else {
                throw new Error('Missing access token in response.');
            }
        } catch (err) {
            const errorData = err.response?.data;
            if (
                errorData?.error_code === 'email_not_verified' ||
                err.response?.status === 403
            ) {
                const msg = extractApiError(
                    err,
                    'Please verify your email address before logging in.'
                );
                setUnverifiedEmail(errorData?.email || username.trim());
                setVerifyError('');
                setVerifySuccess('');
                setShowUpdateEmail(false);
                setError(msg);
            } else if (
                errorData?.error_code === 'invalid_credentials' ||
                errorData?.error_code === 'user_not_found'
            ) {
                const msg = 'Invalid username, email, or password.';
                setError(msg);
                toast.error(msg);
            } else {
                const msg = extractApiError(
                    err,
                    'Invalid username, email, or password.'
                );
                setError(msg);
                toast.error(msg);
            }

            setShake(true);
            setTimeout(() => setShake(false), 500);
        } finally {
            setLoading(false);
        }
    };

    const handleResendVerification = async () => {
        if (!unverifiedEmail) return;
        setVerifyLoading(true);
        setVerifyError('');
        setVerifySuccess('');
        try {
            await axios.post('/auth/users/resend-verification', {
                email: unverifiedEmail,
            });
            const msg = 'Verification email sent! Please check your inbox.';
            setVerifySuccess(msg);
            toast.success(msg);
        } catch (err) {
            const msg = extractApiError(err, 'Failed to resend verification email.');
            setVerifyError(msg);
        } finally {
            setVerifyLoading(false);
        }
    };

    const handleUpdateEmail = async (e) => {
        e.preventDefault();
        setVerifyLoading(true);
        setVerifyError('');
        setVerifySuccess('');
        try {
            await axios.post('/auth/users/update-unverified-email', {
                current_email: unverifiedEmail,
                new_email: newEmail.trim(),
                password: updatePassword,
            });
            const updated = newEmail.trim();
            setUnverifiedEmail(updated);
            setShowUpdateEmail(false);
            setNewEmail('');
            setUpdatePassword('');
            const msg = `Email updated and verification link sent to ${updated}.`;
            setVerifySuccess(msg);
            toast.success(msg);
        } catch (err) {
            setVerifyError(extractApiError(err, 'Failed to update email address.'));
        } finally {
            setVerifyLoading(false);
        }
    };

    const closeVerificationDialog = () => {
        setUnverifiedEmail(null);
        setShowUpdateEmail(false);
        setVerifyError('');
        setVerifySuccess('');
        setUpdatePassword('');
    };

    return (
        <div className="bg-bg-base font-body antialiased min-h-screen flex items-center justify-center p-4 text-text-primary transition-colors duration-300">
            <SEO
                title="Login"
                description="Log in to your Aura account to connect with your friends and pick up right where you left off."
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

            <div className="bg-bg-surface rounded-3xl shadow-2xl w-full max-w-5xl flex overflow-hidden flex-col md:flex-row relative border border-border-default">
                <AuthBrandPanel
                    headline="Welcome back to your circle."
                    subtitle="Pick up right where your conversations, stories, and favorite creators left off."
                />

                <div className="w-full md:w-7/12 p-6 sm:p-10 md:p-12 lg:p-14 flex flex-col justify-center">
                    {/* Mobile Aura Brand */}
                    <div className="flex items-center gap-2.5 mb-6 md:hidden">
                        <div className="size-9 rounded-xl bg-brand-primary text-on-brand flex items-center justify-center font-display font-black text-lg">
                            A
                        </div>
                        <span className="font-display font-black text-xl tracking-tight bg-gradient-to-r from-brand-primary to-brand-mid bg-clip-text text-transparent">
                            AURA
                        </span>
                    </div>

                    <div className="max-w-md mx-auto w-full">
                        <div className="mb-7">
                            <h1 className="text-3xl sm:text-4xl font-bold text-text-primary mb-2 font-display">
                                Log in
                            </h1>
                            <p className="text-text-secondary text-sm">
                                Enter your username or email to access your Aura account.
                            </p>
                        </div>

                        {notice && (
                            <div
                                role="status"
                                className="mb-5 p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-start gap-3 text-emerald-900 dark:text-emerald-200 text-sm"
                            >
                                <CheckCircle className="size-5 shrink-0 mt-0.5" aria-hidden="true" />
                                <span>{notice}</span>
                            </div>
                        )}

                        {error && !unverifiedEmail && (
                            <div
                                id="login-error"
                                role="alert"
                                className="mb-5 p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 flex items-start gap-3 text-red-900 dark:text-red-200 text-sm"
                            >
                                <AlertCircle className="size-5 shrink-0 mt-0.5" aria-hidden="true" />
                                <span>{error}</span>
                            </div>
                        )}

                        <form
                            onSubmit={handleSubmit}
                            className={`space-y-5 ${shake ? 'animate-shake' : ''}`}
                        >
                            <div className="space-y-1.5">
                                <label
                                    htmlFor="username"
                                    className="block text-xs font-semibold text-text-secondary"
                                >
                                    Username or Email
                                </label>
                                <div className="relative">
                                    <input
                                        id="username"
                                        name="username"
                                        type="text"
                                        autoComplete="username"
                                        value={username}
                                        onChange={(e) => setUsername(e.target.value)}
                                        aria-invalid={Boolean(error && !unverifiedEmail)}
                                        aria-describedby={error && !unverifiedEmail ? 'login-error' : undefined}
                                        className="w-full min-h-[48px] pl-4 pr-11 py-3 rounded-xl border border-border-ui bg-bg-base text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-brand-primary focus:border-brand-primary transition-colors text-sm"
                                        placeholder="Enter your username or email"
                                        required
                                    />
                                    <User
                                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-text-tertiary size-5 pointer-events-none"
                                        aria-hidden="true"
                                    />
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <label
                                    htmlFor="password"
                                    className="block text-xs font-semibold text-text-secondary"
                                >
                                    Password
                                </label>
                                <div className="relative">
                                    <input
                                        id="password"
                                        name="password"
                                        type={showPassword ? 'text' : 'password'}
                                        autoComplete="current-password"
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        aria-invalid={Boolean(error && !unverifiedEmail)}
                                        aria-describedby={error && !unverifiedEmail ? 'login-error' : undefined}
                                        className="w-full min-h-[48px] pl-4 pr-12 py-3 rounded-xl border border-border-ui bg-bg-base text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-brand-primary focus:border-brand-primary transition-colors text-sm"
                                        placeholder="Enter your password"
                                        required
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword((prev) => !prev)}
                                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                                        className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-text-secondary hover:text-brand-primary transition-colors"
                                    >
                                        {showPassword ? (
                                            <EyeOff className="size-5" aria-hidden="true" />
                                        ) : (
                                            <Eye className="size-5" aria-hidden="true" />
                                        )}
                                    </button>
                                </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                                <label
                                    htmlFor="rememberMe"
                                    className="inline-flex min-h-[44px] items-center gap-2.5 cursor-pointer select-none"
                                >
                                    <input
                                        id="rememberMe"
                                        type="checkbox"
                                        checked={rememberMe}
                                        onChange={(e) => setRememberMe(e.target.checked)}
                                        className="size-4 rounded border-border-ui accent-brand-primary"
                                    />
                                    <span className="text-text-secondary text-xs sm:text-sm">
                                        Keep me logged in
                                    </span>
                                </label>
                                <Link
                                    href="/forgot-password"
                                    className="text-xs sm:text-sm text-text-accent hover:underline font-semibold py-2"
                                >
                                    Forgot password?
                                </Link>
                            </div>

                            <button
                                type="submit"
                                disabled={loading}
                                className="w-full min-h-[48px] bg-brand-primary hover:bg-primary-hover text-on-brand font-bold py-3 px-4 rounded-xl shadow-md transition-colors flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                {loading ? (
                                    <>
                                        <Loader2 className="size-5 animate-spin" aria-hidden="true" />
                                        <span>Logging in...</span>
                                    </>
                                ) : (
                                    'Log in'
                                )}
                            </button>
                        </form>

                        <div className="mt-7 text-center text-sm text-text-secondary space-y-3">
                            <p>
                                Don&apos;t have an account?{' '}
                                <Link
                                    href="/signup"
                                    className="text-text-accent font-bold hover:underline"
                                >
                                    Create account
                                </Link>
                            </p>
                            <p className="text-xs text-text-tertiary">
                                <Link href="/privacy" className="hover:underline">
                                    Privacy Policy
                                </Link>
                                {' · '}
                                <Link href="/terms" className="hover:underline">
                                    Terms of Service
                                </Link>
                            </p>
                        </div>
                    </div>
                </div>
            </div>

            {/* Email Verification Recovery Dialog */}
            <Dialog
                open={Boolean(unverifiedEmail)}
                onClose={closeVerificationDialog}
                title="Verify your email"
                description={`Your account (${unverifiedEmail || ''}) needs email verification before logging in.`}
                className="max-w-md"
            >
                <div className="space-y-4">
                    <div className="flex items-center gap-3 p-3 rounded-xl bg-bg-subtle border border-border-default">
                        <Mail className="size-5 text-text-accent shrink-0" aria-hidden="true" />
                        <p className="text-sm text-text-secondary">
                            Check your inbox and spam folder for the verification link sent to{' '}
                            <span className="font-semibold text-text-primary break-all">
                                {unverifiedEmail}
                            </span>
                            .
                        </p>
                    </div>

                    {verifyError && (
                        <div
                            id="verify-dialog-error"
                            role="alert"
                            className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 flex items-start gap-2.5 text-red-900 dark:text-red-200 text-sm"
                        >
                            <AlertCircle className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{verifyError}</span>
                        </div>
                    )}

                    {verifySuccess && (
                        <div
                            role="status"
                            className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-start gap-2.5 text-emerald-900 dark:text-emerald-200 text-sm"
                        >
                            <CheckCircle className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{verifySuccess}</span>
                        </div>
                    )}

                    {!showUpdateEmail ? (
                        <div className="flex flex-col gap-2.5">
                            <button
                                type="button"
                                onClick={handleResendVerification}
                                disabled={verifyLoading}
                                className="w-full min-h-[46px] bg-brand-primary hover:bg-primary-hover text-on-brand font-bold py-2.5 px-4 rounded-xl transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                            >
                                {verifyLoading ? (
                                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                                ) : (
                                    'Resend Verification Email'
                                )}
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setVerifyError('');
                                    setVerifySuccess('');
                                    setShowUpdateEmail(true);
                                }}
                                className="w-full min-h-[44px] bg-bg-subtle hover:bg-bg-muted text-text-primary font-semibold py-2.5 px-4 rounded-xl border border-border-default transition-colors flex items-center justify-center gap-2 text-sm"
                            >
                                <Edit2 className="size-4" aria-hidden="true" />
                                Change Email Address
                            </button>
                        </div>
                    ) : (
                        <form onSubmit={handleUpdateEmail} className="space-y-4">
                            <div className="space-y-1.5">
                                <label
                                    htmlFor="newEmail"
                                    className="block text-xs font-semibold text-text-secondary"
                                >
                                    New Email Address
                                </label>
                                <input
                                    id="newEmail"
                                    type="email"
                                    autoComplete="email"
                                    value={newEmail}
                                    onChange={(e) => setNewEmail(e.target.value)}
                                    placeholder="Enter new email address"
                                    aria-invalid={Boolean(verifyError)}
                                    aria-describedby={verifyError ? 'verify-dialog-error' : undefined}
                                    required
                                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-border-ui bg-bg-base text-text-primary placeholder:text-text-tertiary text-sm focus:ring-2 focus:ring-brand-primary focus:outline-none"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label
                                    htmlFor="updatePassword"
                                    className="block text-xs font-semibold text-text-secondary"
                                >
                                    Password to Confirm
                                </label>
                                <div className="relative">
                                    <input
                                        id="updatePassword"
                                        type={showUpdatePassword ? 'text' : 'password'}
                                        autoComplete="current-password"
                                        value={updatePassword}
                                        onChange={(e) => setUpdatePassword(e.target.value)}
                                        placeholder="Enter your password"
                                        aria-invalid={Boolean(verifyError)}
                                        aria-describedby={verifyError ? 'verify-dialog-error' : undefined}
                                        required
                                        className="w-full min-h-[44px] pl-4 pr-12 py-2.5 rounded-xl border border-border-ui bg-bg-base text-text-primary placeholder:text-text-tertiary text-sm focus:ring-2 focus:ring-brand-primary focus:outline-none"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowUpdatePassword((prev) => !prev)}
                                        aria-label={showUpdatePassword ? 'Hide password' : 'Show password'}
                                        className="absolute right-0 top-1/2 -translate-y-1/2 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-text-secondary hover:text-brand-primary"
                                    >
                                        {showUpdatePassword ? (
                                            <EyeOff className="size-4" aria-hidden="true" />
                                        ) : (
                                            <Eye className="size-4" aria-hidden="true" />
                                        )}
                                    </button>
                                </div>
                            </div>
                            <div className="flex gap-2.5">
                                <button
                                    type="submit"
                                    disabled={verifyLoading}
                                    className="flex-1 min-h-[44px] bg-brand-primary hover:bg-primary-hover text-on-brand font-bold py-2 px-4 rounded-xl transition-colors flex items-center justify-center gap-2 disabled:opacity-60 text-sm"
                                >
                                    {verifyLoading ? (
                                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                                    ) : (
                                        'Update & Resend'
                                    )}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowUpdateEmail(false);
                                        setVerifyError('');
                                    }}
                                    className="flex-1 min-h-[44px] bg-bg-subtle hover:bg-bg-muted text-text-primary font-semibold py-2 px-4 rounded-xl border border-border-default transition-colors text-sm"
                                >
                                    Cancel
                                </button>
                            </div>
                        </form>
                    )}
                </div>
            </Dialog>
        </div>
    );
};

export default Login;
