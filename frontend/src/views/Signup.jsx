"use client";
import React, { useState } from 'react';
import Link from 'next/link';
import axios from '../api/axios';
import { useTheme } from '../context/ThemeContext';
import SEO from '../components/SEO';
import { useToast } from '../components/ui/ToastProvider';
import { extractApiError } from '../utils/errors';
import { AlertCircle, CheckCircle, Eye, EyeOff, Loader2, Moon, Sun } from 'lucide-react';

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

function SignupBrandPanel() {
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
                    Share your story on your terms.
                </p>
                <p className="text-sm text-[#FDF0CC]/90 leading-relaxed max-w-xs">
                    Private controls, real-time messaging, and a calm space built for genuine connection.
                </p>
            </div>
            <div className="relative z-10 text-xs text-[#F0C8A8]/85">
                You own your audience and your data.
            </div>
        </div>
    );
}

const Signup = () => {
    const { isDarkMode, toggleTheme } = useTheme();
    const toast = useToast();
    const [formData, setFormData] = useState({
        username: '',
        email: '',
        password: '',
        first_name: '',
        last_name: '',
    });
    const [acceptedTerms, setAcceptedTerms] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState(null);
    const [submittedEmail, setSubmittedEmail] = useState('');
    const [loading, setLoading] = useState(false);

    const strength = getPasswordStrength(formData.password);

    const handleChange = (e) => {
        setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError(null);

        if (formData.password.length < 8) {
            setError('Password must be at least 8 characters long.');
            return;
        }

        if (!acceptedTerms) {
            setError('Please confirm you are 13+ and agree to the Privacy Policy and Terms of Service.');
            return;
        }

        setLoading(true);
        try {
            const payload = {
                username: formData.username.trim(),
                email: formData.email.trim(),
                password: formData.password,
                first_name: formData.first_name.trim(),
                last_name: formData.last_name.trim(),
            };
            await axios.post('/auth/users/signup', payload);
            setSubmittedEmail(payload.email);
            toast.success('Account created! Check your email to verify.');
        } catch (err) {
            const errorData = err.response?.data;
            if (errorData?.error_code === 'user_already_exists') {
                setError(
                    <span>
                        An account with this email or username already exists. Would you like to{' '}
                        <Link href="/login" className="font-bold underline">
                            Log in
                        </Link>{' '}
                        or{' '}
                        <Link href="/forgot-password" className="font-bold underline">
                            Reset Password
                        </Link>
                        ?
                    </span>
                );
            } else {
                const msg = extractApiError(err, 'Registration failed. Please try again.');
                setError(msg);
                toast.error(msg);
            }
        } finally {
            setLoading(false);
        }
    };

    if (submittedEmail) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-bg-base p-4 text-text-primary">
                <SEO
                    title="Verify Your Email"
                    description="Check your inbox to verify your new Aura account."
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
                <div className="w-full max-w-md bg-bg-surface rounded-3xl shadow-xl border border-border-default p-8 text-center">
                    <div className="size-16 bg-emerald-100 dark:bg-emerald-950/50 rounded-full flex items-center justify-center mx-auto mb-5 text-emerald-700 dark:text-emerald-400">
                        <CheckCircle className="size-9" aria-hidden="true" />
                    </div>
                    <h1 className="text-2xl font-display font-bold text-text-primary mb-2">
                        Account Created
                    </h1>
                    <p className="text-text-secondary text-sm leading-relaxed mb-6">
                        We sent a verification link to{' '}
                        <span className="font-semibold text-text-primary break-all">
                            {submittedEmail}
                        </span>
                        . Please verify your email before logging in.
                    </p>
                    <Link
                        href="/login"
                        className="inline-flex w-full min-h-[48px] items-center justify-center rounded-xl bg-brand-primary hover:bg-primary-hover text-on-brand font-bold transition-colors shadow-md"
                    >
                        Go to Login
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <div className="bg-bg-base font-body min-h-screen flex items-center justify-center p-4 antialiased transition-colors duration-300 text-text-primary">
            <SEO
                title="Create Account"
                description="Join Aura today! Create an account to connect with friends and explore new horizons."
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

            <div className="bg-bg-surface rounded-3xl shadow-2xl overflow-hidden w-full max-w-5xl flex flex-col md:flex-row border border-border-default">
                <SignupBrandPanel />

                <div className="w-full md:w-7/12 p-6 sm:p-10 md:p-12 lg:p-14 flex flex-col justify-center bg-bg-surface">
                    <div className="flex items-center gap-2.5 mb-6 md:hidden">
                        <div className="size-9 rounded-xl bg-brand-primary text-on-brand flex items-center justify-center font-display font-black text-lg">
                            A
                        </div>
                        <span className="font-display font-black text-xl tracking-tight bg-gradient-to-r from-brand-primary to-brand-mid bg-clip-text text-transparent">
                            AURA
                        </span>
                    </div>

                    <div className="max-w-md mx-auto w-full">
                        <div className="mb-6">
                            <h1 className="text-3xl font-bold text-text-primary mb-2 font-display">
                                Create Account
                            </h1>
                            <p className="text-text-secondary text-sm">
                                Enter your details to get started on Aura.
                            </p>
                        </div>

                        {error && (
                            <div
                                id="signup-error"
                                role="alert"
                                className="mb-5 p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 flex items-start gap-3 text-red-900 dark:text-red-200 text-sm"
                            >
                                <AlertCircle className="size-5 shrink-0 mt-0.5" aria-hidden="true" />
                                <span>{error}</span>
                            </div>
                        )}

                        <form onSubmit={handleSubmit} className="space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <label
                                        htmlFor="first_name"
                                        className="block text-xs font-semibold text-text-secondary"
                                    >
                                        First Name
                                    </label>
                                    <input
                                        id="first_name"
                                        name="first_name"
                                        type="text"
                                        autoComplete="given-name"
                                        required
                                        value={formData.first_name}
                                        onChange={handleChange}
                                        aria-invalid={Boolean(error)}
                                        placeholder="Ada"
                                        className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-bg-base border border-border-ui text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-brand-primary focus:border-brand-primary transition-colors text-sm"
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <label
                                        htmlFor="last_name"
                                        className="block text-xs font-semibold text-text-secondary"
                                    >
                                        Last Name
                                    </label>
                                    <input
                                        id="last_name"
                                        name="last_name"
                                        type="text"
                                        autoComplete="family-name"
                                        required
                                        value={formData.last_name}
                                        onChange={handleChange}
                                        aria-invalid={Boolean(error)}
                                        placeholder="Lovelace"
                                        className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-bg-base border border-border-ui text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-brand-primary focus:border-brand-primary transition-colors text-sm"
                                    />
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <label
                                    htmlFor="username"
                                    className="block text-xs font-semibold text-text-secondary"
                                >
                                    Username
                                </label>
                                <input
                                    id="username"
                                    name="username"
                                    type="text"
                                    autoComplete="username"
                                    required
                                    value={formData.username}
                                    onChange={handleChange}
                                    aria-invalid={Boolean(error)}
                                    placeholder="Choose a unique username"
                                    className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-bg-base border border-border-ui text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-brand-primary focus:border-brand-primary transition-colors text-sm"
                                />
                            </div>

                            <div className="space-y-1.5">
                                <label
                                    htmlFor="email"
                                    className="block text-xs font-semibold text-text-secondary"
                                >
                                    Email
                                </label>
                                <input
                                    id="email"
                                    name="email"
                                    type="email"
                                    autoComplete="email"
                                    required
                                    value={formData.email}
                                    onChange={handleChange}
                                    aria-invalid={Boolean(error)}
                                    placeholder="you@example.com"
                                    className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-bg-base border border-border-ui text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-brand-primary focus:border-brand-primary transition-colors text-sm"
                                />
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
                                        autoComplete="new-password"
                                        required
                                        minLength={8}
                                        value={formData.password}
                                        onChange={handleChange}
                                        aria-invalid={Boolean(error)}
                                        aria-describedby="password-hint"
                                        placeholder="At least 8 characters"
                                        className="w-full min-h-[46px] pl-4 pr-12 py-2.5 rounded-xl bg-bg-base border border-border-ui text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-brand-primary focus:border-brand-primary transition-colors text-sm"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword((prev) => !prev)}
                                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                                        className="absolute right-0 top-1/2 -translate-y-1/2 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-text-secondary hover:text-brand-primary transition-colors"
                                    >
                                        {showPassword ? (
                                            <EyeOff className="size-5" aria-hidden="true" />
                                        ) : (
                                            <Eye className="size-5" aria-hidden="true" />
                                        )}
                                    </button>
                                </div>
                                <div id="password-hint" className="space-y-1.5 pt-0.5">
                                    {formData.password ? (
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
                                            Must be at least 8 characters. Mix letters, numbers, or symbols for a stronger password.
                                        </p>
                                    )}
                                </div>
                            </div>

                            <label
                                htmlFor="consent"
                                className="flex items-start gap-3 p-3 rounded-xl bg-bg-subtle/60 border border-border-default cursor-pointer text-xs leading-relaxed text-text-secondary"
                            >
                                <input
                                    id="consent"
                                    type="checkbox"
                                    required
                                    checked={acceptedTerms}
                                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                                    aria-invalid={Boolean(error && !acceptedTerms)}
                                    className="mt-0.5 size-4 shrink-0 rounded border-border-ui accent-brand-primary"
                                />
                                <span>
                                    I confirm that I am at least <strong>13 years old</strong> and agree to Aura&apos;s{' '}
                                    <Link
                                        href="/privacy"
                                        className="font-semibold text-text-accent hover:underline"
                                    >
                                        Privacy Policy
                                    </Link>{' '}
                                    and{' '}
                                    <Link
                                        href="/terms"
                                        className="font-semibold text-text-accent hover:underline"
                                    >
                                        Terms of Service
                                    </Link>
                                    .
                                </span>
                            </label>

                            <button
                                type="submit"
                                disabled={loading}
                                className="w-full min-h-[48px] bg-brand-primary hover:bg-primary-hover text-on-brand font-bold py-3 px-4 rounded-xl shadow-md transition-colors flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                {loading ? (
                                    <>
                                        <Loader2 className="size-5 animate-spin" aria-hidden="true" />
                                        <span>Creating account...</span>
                                    </>
                                ) : (
                                    'Create Account'
                                )}
                            </button>
                        </form>

                        <div className="mt-6 text-center text-sm text-text-secondary">
                            Already have an account?{' '}
                            <Link
                                href="/login"
                                className="font-bold text-text-accent hover:underline"
                            >
                                Log in
                            </Link>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default Signup;
