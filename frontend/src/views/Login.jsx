"use client";
import React, { useState, useEffect } from 'react';
import { useNavigate, Link, useLocation } from '../lib/react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import axios from '../api/axios';
import SEO from '../components/SEO';
import { Sun, Moon, User, Eye, EyeOff, LayoutGrid, AlertCircle, Loader2, CheckCircle, Mail, Edit2 } from 'lucide-react';

const Login = () => {
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [rememberMe, setRememberMe] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [shake, setShake] = useState(false);
    const [unverifiedEmail, setUnverifiedEmail] = useState(null);
    const [showUpdateEmail, setShowUpdateEmail] = useState(false);
    const [newEmail, setNewEmail] = useState('');
    const [updatePassword, setUpdatePassword] = useState('');
    const [resendSuccess, setResendSuccess] = useState('');
    const [resendLoading, setResendLoading] = useState(false);
    const [verificationSuccess, setVerificationSuccess] = useState(false);
    const navigate = useNavigate();
    const location = useLocation();
    const { login } = useAuth();
    const { isDarkMode, toggleTheme } = useTheme();

    useEffect(() => {
        const queryParams = new URLSearchParams(location.search);
        if (queryParams.get('verified') === 'true') {
            setVerificationSuccess(true);
            // Clear the query parameter without refreshing the page
            navigate('/login', { replace: true });
        }
    }, [location, navigate]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setUnverifiedEmail(null);
        setResendSuccess('');
        setLoading(true);

        try {
            const params = new URLSearchParams();
            params.append('username', username);
            params.append('password', password);

            const response = await axios.post('/auth/users/login', params, {
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded'
                }
            });

            if (response.data.access_token) {
                const { access_token, refresh_token } = response.data;
                await login(access_token, refresh_token, rememberMe);
                navigate('/');
            }
        } catch (err) {
            console.error('Login error', err);
            const errorData = err.response?.data;

            if (errorData?.error_code === 'email_not_verified' || err.response?.status === 403) {
                setUnverifiedEmail(errorData?.email || username);
                setError(errorData?.message || 'Email not verified');
            } else if (errorData?.error_code === 'invalid_credentials' || errorData?.error_code === 'user_not_found') {
                setError('Invalid username or password');
            } else {
                setError(errorData?.message || errorData?.detail || 'Invalid username or password');
            }

            setShake(true);
            setTimeout(() => setShake(false), 500);
        } finally {
            setLoading(false);
        }
    };

    const handleResendVerification = async () => {
        setResendLoading(true);
        setError('');
        setResendSuccess('');
        try {
            await axios.post('/auth/users/resend-verification', { email: unverifiedEmail });
            setResendSuccess('Verification email sent! Please check your inbox.');
        } catch (err) {
            setError(err.response?.data?.message || 'Failed to resend verification email.');
        } finally {
            setResendLoading(false);
        }
    };

    const handleUpdateEmail = async (e) => {
        e.preventDefault();
        setResendLoading(true);
        setError('');
        setResendSuccess('');
        try {
            await axios.post('/auth/users/update-unverified-email', {
                current_email: unverifiedEmail,
                new_email: newEmail,
                password: updatePassword
            });
            setResendSuccess('Email updated and verification link sent to your new email.');
            setUnverifiedEmail(newEmail);
            setShowUpdateEmail(false);
        } catch (err) {
            setError(err.response?.data?.message || 'Failed to update email.');
        } finally {
            setResendLoading(false);
        }
    };

    return (
        <div className="bg-gray-50 dark:bg-[#1a1a2e] font-body antialiased min-h-screen flex items-center justify-center p-4 text-gray-900 dark:text-[#e0e0e0] transition-colors duration-300">
            <SEO
                title="Login"
                description="Log in to your WeTalk account to connect with your friends and pick up right where you left off."
            />
            <style>{`
                @keyframes subtle-zoom {
                    0% { transform: scale(1); }
                    50% { transform: scale(1.1); }
                    100% { transform: scale(1); }
                }
                .animate-subtle-zoom {
                    animation: subtle-zoom 20s ease-in-out infinite;
                }
                @keyframes shake {
                    0%, 100% { transform: translateX(0); }
                    10%, 30%, 50%, 70%, 90% { transform: translateX(-4px); }
                    20%, 40%, 60%, 80% { transform: translateX(4px); }
                }
                .animate-shake {
                    animation: shake 0.5s cubic-bezier(.36,.07,.19,.97) both;
                }
            `}</style>
            {/* Verification Success Toast */}
            {verificationSuccess && (
                <div className="fixed top-6 left-1/2 transform -translate-x-1/2 z-[70] animate-in fade-in slide-in-from-top-5 duration-300">
                    <div className="backdrop-blur-xl bg-green-500/90 border border-green-400 shadow-2xl rounded-2xl px-6 py-4 flex items-center gap-4 min-w-[320px]">
                        <div className="flex items-center justify-center w-10 h-10 rounded-full bg-white/20">
                            <CheckCircle className="size-6 text-white" />
                        </div>
                        <div className="flex-1">
                            <h4 className="font-bold text-sm text-white font-display">Account Verified</h4>
                            <p className="text-xs text-green-50 text-medium mt-0.5">Your email has been successfully verified. You can now log in.</p>
                        </div>
                        <button onClick={() => setVerificationSuccess(false)} className="text-white/60 hover:text-white transition-colors">
                            <span className="text-xl">×</span>
                        </button>
                    </div>
                </div>
            )}

            {/* Notification Toast (Error handling) */}
            {error && !unverifiedEmail && (
                <div className="fixed top-6 left-1/2 transform -translate-x-1/2 z-[60] animate-in fade-in slide-in-from-top-5 duration-300">
                    <div className="backdrop-blur-xl bg-white/60 dark:bg-black/60 border border-white/40 dark:border-white/10 shadow-2xl rounded-2xl px-6 py-4 flex items-center gap-4 min-w-[320px] max-w-md">
                        <div className="flex items-center justify-center w-10 h-10 rounded-full bg-red-100/50 dark:bg-red-900/30 shadow-inner">
                            <AlertCircle className="size-6 text-red-600 dark:text-red-400" />
                        </div>
                        <div className="flex-1">
                            <h4 className="font-bold text-sm text-gray-900 dark:text-white font-display">Login Failed</h4>
                            <p className="text-xs text-gray-700 dark:text-gray-300 font-medium mt-0.5">{error}</p>
                        </div>
                    </div>
                </div>
            )}

            {/* Email Verification Options */}
            {unverifiedEmail && (
                <div className="fixed top-6 left-1/2 transform -translate-x-1/2 z-[60] animate-in fade-in slide-in-from-top-5 duration-300 w-full max-w-md px-4">
                    <div className="backdrop-blur-xl bg-white/80 dark:bg-gray-900/80 border border-blue-200 dark:border-blue-900 shadow-2xl rounded-2xl p-6 flex flex-col gap-4">
                        <div className="flex items-center gap-4">
                            <div className="flex items-center justify-center w-12 h-12 rounded-full bg-blue-100 dark:bg-blue-900/30">
                                <Mail className="size-6 text-blue-600 dark:text-blue-400" />
                            </div>
                            <div className="flex-1">
                                <h4 className="font-bold text-lg text-gray-900 dark:text-white font-display">Verify your email</h4>
                                <p className="text-sm text-gray-600 dark:text-gray-400">We sent an email to <span className="font-semibold text-blue-600 dark:text-blue-400">{unverifiedEmail}</span>. Please check your inbox and click the link to verify.</p>
                            </div>
                        </div>

                        {!showUpdateEmail ? (
                            <div className="flex flex-col gap-2 mt-2">
                                <button
                                    onClick={handleResendVerification}
                                    disabled={resendLoading}
                                    className="w-full bg-[#334BA2] hover:bg-[#253a85] text-white font-bold py-2.5 px-4 rounded-lg shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                                >
                                    {resendLoading ? <Loader2 className="size-4 animate-spin" /> : "Resend Verification Email"}
                                </button>
                                <button
                                    onClick={() => setShowUpdateEmail(true)}
                                    className="w-full bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 font-medium py-2 px-4 rounded-lg transition-all flex items-center justify-center gap-2"
                                >
                                    <Edit2 className="size-4" /> Change Email Address
                                </button>
                                <button
                                    onClick={() => setUnverifiedEmail(null)}
                                    className="text-gray-500 text-xs mt-2 hover:underline"
                                >
                                    Dismiss
                                </button>
                            </div>
                        ) : (
                            <form onSubmit={handleUpdateEmail} className="flex flex-col gap-3 mt-2">
                                <div className="space-y-1">
                                    <label htmlFor="newEmail" className="text-[10px] font-bold uppercase text-gray-500 dark:text-gray-400 ml-1">New Email Address</label>
                                    <input
                                        id="newEmail"
                                        type="email"
                                        value={newEmail}
                                        onChange={(e) => setNewEmail(e.target.value)}
                                        placeholder="Enter new email"
                                        required
                                        className="w-full px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-[#334BA2] focus:outline-none"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <label htmlFor="updatePassword" className="text-[10px] font-bold uppercase text-gray-500 dark:text-gray-400 ml-1">Password to Confirm</label>
                                    <input
                                        id="updatePassword"
                                        type="password"
                                        value={updatePassword}
                                        onChange={(e) => setUpdatePassword(e.target.value)}
                                        placeholder="Enter your password"
                                        required
                                        className="w-full px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm focus:ring-2 focus:ring-[#334BA2] focus:outline-none"
                                    />
                                </div>
                                <div className="flex gap-2 mt-2">
                                    <button
                                        type="submit"
                                        disabled={resendLoading}
                                        className="flex-1 bg-green-600 hover:bg-green-700 text-white font-bold py-2 rounded-lg shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                                    >
                                        {resendLoading ? <Loader2 className="size-4 animate-spin" /> : "Update & Resend"}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setShowUpdateEmail(false)}
                                        className="flex-1 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 font-bold py-2 rounded-lg transition-all"
                                    >
                                        Cancel
                                    </button>
                                </div>
                            </form>
                        )}
                    </div>
                </div>
            )}

            {/* Success Toast */}
            {resendSuccess && (
                <div className="fixed top-6 left-1/2 transform -translate-x-1/2 z-[70] animate-in fade-in slide-in-from-top-5 duration-300">
                    <div className="backdrop-blur-xl bg-green-500/90 border border-green-400 shadow-2xl rounded-2xl px-6 py-4 flex items-center gap-4 min-w-[320px]">
                        <div className="flex items-center justify-center w-10 h-10 rounded-full bg-white/20">
                            <CheckCircle className="size-6 text-white" />
                        </div>
                        <div className="flex-1">
                            <h4 className="font-bold text-sm text-white font-display">Success</h4>
                            <p className="text-xs text-green-50 text-medium mt-0.5">{resendSuccess}</p>
                        </div>
                        <button onClick={() => setResendSuccess('')} className="text-white/60 hover:text-white transition-colors">
                            <span className="text-xl">×</span>
                        </button>
                    </div>
                </div>
            )}

            {/* Theme Toggle */}
            <button
                onClick={toggleTheme}
                aria-label="Toggle Theme"
                className="fixed top-6 right-6 z-50 p-3 rounded-full bg-white dark:bg-[#24243e] text-gray-800 dark:text-white shadow-lg hover:shadow-xl hover:scale-105 transition-all duration-300 border border-gray-200 dark:border-gray-700 group focus:outline-none"
            >
                {isDarkMode ? (
                    <Sun className="size-6 group-hover:rotate-12 transition-transform duration-300" />
                ) : (
                    <Moon className="size-6 group-hover:-rotate-12 transition-transform duration-300" />
                )}
            </button>

            {/* Main Card */}
            <div className="bg-white dark:bg-[#24243e] rounded-2xl shadow-2xl w-full max-w-5xl flex overflow-hidden min-h-[600px] flex-col md:flex-row relative transition-colors duration-300">

                {/* Left Side (Image) */}
                <div className="hidden md:flex w-full md:w-1/2 relative bg-gray-900 overflow-hidden order-1 md:order-1 flex-col justify-center items-center text-white p-8">
                    <div className="absolute inset-0 z-0">
                        <img
                            alt="Abstract background"
                            className="w-full h-full object-cover opacity-80 mix-blend-overlay animate-subtle-zoom"
                            src="https://lh3.googleusercontent.com/aida-public/AB6AXuBV_Ht34b0kebMA-ZpRg1jhfIGLLKd_ltwLJSDM2Am-xyLbkR9Uo3jsy-teR_bq5NvcpQYHwnUblAhonOI_UV2evIMe4KDgTardZjXQ8QzL7xG2G5A26gTIfiwIBjvFwc2sXY7h97Aw67FnfvJM-P9Ly2r44Kmvcxr_3q2xmEz8vioPWXSEtjNXyq9NiaNVdtalwGdcq8m5ukj50I7VmsI9OkIK9vE6k95e5EU4xsbD4SFbwijvhV-YDYnF0q8OfkDJXpNW0p1rUtxd"
                            fetchpriority="high"
                            width="600"
                            height="800"
                        />
                        <div className="absolute inset-0 bg-[#334BA2]/90 via-purple-900/80 to-black/90 mix-blend-multiply"></div>
                        <div className="absolute top-0 right-0 w-full h-full bg-gradient-to-bl from-[#7987C2]/20 to-transparent"></div>
                    </div>

                    <div className="relative z-10 text-center max-w-md backdrop-blur-sm bg-black/20 p-8 rounded-2xl border border-white/10 shadow-2xl">
                        <div className="w-16 h-16 bg-white/10 rounded-full flex items-center justify-center mx-auto mb-6 backdrop-blur-md border border-white/20">
                            <LayoutGrid className="size-8 text-white" />
                        </div>
                        <h2 className="text-4xl md:text-5xl font-bold mb-4 font-display tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-white to-gray-300 drop-shadow-md animate-in fade-in slide-in-from-bottom-8 duration-1000">
                            Welcome <br /> back!
                        </h2>
                        <p className="text-blue-100 text-lg font-light leading-relaxed mb-8 animate-in fade-in slide-in-from-bottom-8 duration-1000 delay-200">
                            Reconnect with your Friends and pick up right where you left off.
                        </p>
                        {/* Decorative blobs */}
                        <div className="absolute -top-10 -left-10 w-32 h-32 bg-purple-500 rounded-full mix-blend-screen filter blur-3xl opacity-30 animate-pulse"></div>
                        <div className="absolute -bottom-10 -right-10 w-32 h-32 bg-blue-500 rounded-full mix-blend-screen filter blur-3xl opacity-30 animate-pulse" style={{ animationDelay: '1s' }}></div>
                    </div>
                </div>

                {/* Right Side (Form) */}
                <div className="w-full md:w-1/2 p-8 md:p-12 lg:p-16 flex flex-col justify-center order-2 md:order-2">
                    <div className="mb-8">
                        <h1 className="text-3xl md:text-4xl font-bold text-gray-900 dark:text-white mb-2 font-display transition-colors duration-300">
                            Login
                        </h1>
                        <p className="text-gray-500 dark:text-gray-400 text-sm transition-colors duration-300">
                            Please enter your login details to log in.
                        </p>
                    </div>

                    <form onSubmit={handleSubmit} className={`space-y-6 ${shake ? 'animate-shake' : ''}`}>
                        <div className="space-y-1">
                            <label htmlFor="username" className="block text-xs font-medium text-gray-700 dark:text-gray-300 ml-1 transition-colors duration-300">
                                Username
                            </label>
                            <div className="relative">
                                <input
                                    id="username"
                                    type="text"
                                    value={username}
                                    onChange={(e) => setUsername(e.target.value)}
                                    className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-[#4a4a6a] bg-transparent text-gray-900 dark:text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-[#334BA2] focus:border-transparent transition-all duration-300 text-sm"
                                    placeholder="Enter your username"
                                    required
                                />
                                <User className="absolute right-3 top-3 text-gray-500 size-5 pointer-events-none" />
                            </div>
                        </div>

                        <div className="space-y-1">
                            <label htmlFor="password" className="block text-xs font-medium text-gray-700 dark:text-gray-300 ml-1 transition-colors duration-300">
                                Password
                            </label>
                            <div className="relative">
                                <input
                                    id="password"
                                    type={showPassword ? "text" : "password"}
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-[#4a4a6a] bg-transparent text-gray-900 dark:text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-[#334BA2] focus:border-transparent transition-all duration-300 text-sm"
                                    placeholder="Enter your password"
                                    required
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword(!showPassword)}
                                    className="absolute right-3 top-3 text-gray-500 hover:text-[#334BA2] transition-colors focus:outline-none"
                                    aria-label={showPassword ? "Hide password" : "Show password"}
                                >
                                    {showPassword ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
                                </button>
                            </div>
                        </div>

                        <div className="flex items-center justify-between text-xs md:text-sm">
                            <label htmlFor="rememberMe" className="flex items-center space-x-2 cursor-pointer">
                                <input
                                    id="rememberMe"
                                    type="checkbox"
                                    checked={rememberMe}
                                    onChange={(e) => setRememberMe(e.target.checked)}
                                    className="form-checkbox h-4 w-4 text-[#334BA2] rounded border-gray-300 dark:border-gray-600 focus:ring-[#334BA2] bg-gray-100 dark:bg-gray-700 transition-colors duration-300 accent-[#334BA2]"
                                />
                                <span className="text-gray-600 dark:text-gray-400 select-none transition-colors duration-300">
                                    Keep me logged in
                                </span>
                            </label>
                            <Link to="/forgot-password" className="text-[#7987C2] hover:text-blue-400 font-medium transition-colors">
                                Forgot password?
                            </Link>
                        </div>

                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full bg-[#334BA2] hover:bg-[#253a85] text-white font-bold py-3.5 px-4 rounded-lg shadow-md hover:shadow-lg transform active:scale-[0.99] transition-all duration-200 flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
                        >
                            {loading ? (
                                <Loader2 className="size-5 animate-spin" />
                            ) : (
                                "Log in"
                            )}
                        </button>
                    </form>

                    <div className="mt-8 text-center text-sm text-gray-500 dark:text-gray-400 transition-colors duration-300">
                        Don't have an account?{' '}
                        <Link to="/signup" className="text-[#7987C2] font-bold hover:underline">
                            Create account
                        </Link>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default Login;
