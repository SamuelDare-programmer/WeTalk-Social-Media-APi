"use client";
import React, { useState } from 'react';
import Link from 'next/link';
import axios from '../api/axios';
import SEO from '../components/SEO';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../components/ui/ToastProvider';
import { extractApiError } from '../utils/errors';
import { AlertCircle, ArrowLeft, Loader2, Mail, Moon, Sun } from 'lucide-react';

const ForgotPassword = () => {
    const [email, setEmail] = useState('');
    const [loading, setLoading] = useState(false);
    const [submitted, setSubmitted] = useState(false);
    const [error, setError] = useState('');
    const { isDarkMode, toggleTheme } = useTheme();
    const toast = useToast();

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        setError('');
        try {
            await axios.post('/auth/users/password_reset', {
                email: email.trim(),
            });
            setSubmitted(true);
            toast.success('If an account exists, a reset link has been sent.');
        } catch (err) {
            const msg = extractApiError(err, 'Failed to send reset link. Please try again.');
            setError(msg);
            toast.error(msg);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen flex items-center justify-center bg-bg-base p-4 font-body text-text-primary transition-colors duration-300">
            <SEO
                title="Forgot Password"
                description="Forgot your Aura password? Enter your email address and we'll send you a link to reset it."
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
                <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center gap-2.5">
                        <div className="size-9 rounded-xl bg-brand-primary text-on-brand flex items-center justify-center font-display font-black text-lg">
                            A
                        </div>
                        <span className="font-display font-black text-xl tracking-tight bg-gradient-to-r from-brand-primary to-brand-mid bg-clip-text text-transparent">
                            AURA
                        </span>
                    </div>
                    <Link
                        href="/login"
                        className="inline-flex min-h-[44px] items-center gap-1.5 text-sm text-text-secondary hover:text-brand-primary transition-colors font-medium"
                    >
                        <ArrowLeft className="size-4" aria-hidden="true" />
                        Back to Login
                    </Link>
                </div>

                {submitted ? (
                    <div className="text-center py-4">
                        <div className="size-16 bg-emerald-100 dark:bg-emerald-950/50 rounded-full flex items-center justify-center mx-auto mb-5 text-emerald-700 dark:text-emerald-400">
                            <Mail className="size-8" aria-hidden="true" />
                        </div>
                        <h1 className="text-2xl font-display font-bold text-text-primary mb-2">
                            Check your email
                        </h1>
                        <p className="text-text-secondary text-sm leading-relaxed mb-7">
                            If an account matches{' '}
                            <strong className="text-text-primary break-all">{email.trim()}</strong>,
                            we&apos;ve sent a password reset link.
                        </p>
                        <div className="flex flex-col gap-2.5">
                            <Link
                                href="/login"
                                className="inline-flex w-full min-h-[48px] items-center justify-center rounded-xl bg-brand-primary hover:bg-primary-hover text-on-brand font-bold transition-colors shadow-md"
                            >
                                Back to Login
                            </Link>
                            <button
                                type="button"
                                onClick={() => setSubmitted(false)}
                                className="inline-flex w-full min-h-[44px] items-center justify-center rounded-xl bg-bg-subtle hover:bg-bg-muted text-text-primary font-semibold border border-border-default transition-colors text-sm"
                            >
                                Try a different email
                            </button>
                        </div>
                    </div>
                ) : (
                    <>
                        <h1 className="text-3xl font-display font-bold text-text-primary mb-2">
                            Reset Password
                        </h1>
                        <p className="text-text-secondary mb-6 text-sm leading-relaxed">
                            Enter your email address and we&apos;ll send you a link to reset your password.
                        </p>

                        {error && (
                            <div
                                id="forgot-error"
                                role="alert"
                                className="mb-5 p-4 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-900 dark:text-red-200 text-sm rounded-xl flex items-start gap-2.5"
                            >
                                <AlertCircle className="size-5 shrink-0 mt-0.5" aria-hidden="true" />
                                <span>{error}</span>
                            </div>
                        )}

                        <form onSubmit={handleSubmit} className="space-y-5">
                            <div className="space-y-1.5">
                                <label
                                    htmlFor="email"
                                    className="block text-xs font-semibold text-text-secondary"
                                >
                                    Email Address
                                </label>
                                <div className="relative">
                                    <Mail
                                        className="absolute left-3.5 top-1/2 -translate-y-1/2 size-5 text-text-tertiary pointer-events-none"
                                        aria-hidden="true"
                                    />
                                    <input
                                        id="email"
                                        name="email"
                                        type="email"
                                        autoComplete="email"
                                        required
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                        aria-invalid={Boolean(error)}
                                        aria-describedby={error ? 'forgot-error' : undefined}
                                        className="w-full min-h-[48px] pl-11 pr-4 py-3 bg-bg-base border border-border-ui rounded-xl focus:ring-2 focus:ring-brand-primary focus:border-brand-primary outline-none transition-colors text-text-primary placeholder:text-text-tertiary text-sm"
                                        placeholder="you@example.com"
                                    />
                                </div>
                            </div>

                            <button
                                type="submit"
                                disabled={loading}
                                className="w-full min-h-[48px] py-3 bg-brand-primary hover:bg-primary-hover text-on-brand rounded-xl font-bold shadow-md transition-colors disabled:opacity-60 disabled:cursor-not-allowed flex justify-center items-center gap-2"
                            >
                                {loading ? (
                                    <>
                                        <Loader2 className="animate-spin size-5" aria-hidden="true" />
                                        <span>Sending link...</span>
                                    </>
                                ) : (
                                    'Send Reset Link'
                                )}
                            </button>
                        </form>
                    </>
                )}

                <div className="mt-6 pt-5 border-t border-border-default text-center text-xs text-text-secondary">
                    Need an account?{' '}
                    <Link href="/signup" className="font-bold text-text-accent hover:underline">
                        Create account
                    </Link>
                    {' · '}
                    <Link href="/login" className="font-semibold hover:underline">
                        Log in
                    </Link>
                </div>
            </div>
        </div>
    );
};

export default ForgotPassword;