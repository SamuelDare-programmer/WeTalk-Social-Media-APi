"use client";
import React, { useState } from 'react';
import { useNavigate, Link } from '../lib/react-router-dom';
import axios from '../api/axios';
import { useTheme } from '../context/ThemeContext';
import SEO from '../components/SEO';
import { AlertCircle, CheckCircle, Sun, Moon, Eye, EyeOff, LayoutGrid, Loader2 } from 'lucide-react';

const Signup = () => {
    const { isDarkMode, toggleTheme } = useTheme();
    const [formData, setFormData] = useState({
        username: '',
        email: '',
        password: '',
        first_name: '',
        last_name: '',
    });
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState(false);
    const [loading, setLoading] = useState(false);
    const navigate = useNavigate();

    const handleChange = (e) => {
        setFormData({ ...formData, [e.target.name]: e.target.value });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');


        setLoading(true);

        try {
            await axios.post('/auth/users/signup', formData);
            setSuccess(true);
            setTimeout(() => navigate('/login'), 3000);
        } catch (err) {
            console.error('Signup error', err);
            const errorData = err.response?.data;
            if (errorData?.error_code === 'user_already_exists') {
                setError(
                    <span>
                        An account with this email or username already exists. Would you like to{' '}
                        <Link to="/login" className="font-bold underline">Log in</Link> or{' '}
                        <Link to="/forgot-password" className="font-bold underline">Reset Password</Link>?
                    </span>
                );
            } else {
                setError(errorData?.message || errorData?.detail || 'Registration failed. Please try again.');
            }
        } finally {
            setLoading(false);
        }
    };

    if (success) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-bg-base p-4">
                <div className="w-full max-w-[400px] bg-bg-surface rounded-3xl shadow-xl border border-border-default p-8 text-center">
                    <div className="size-16 bg-green-100 dark:bg-green-500/10 rounded-full flex items-center justify-center mx-auto mb-6 text-green-600 dark:text-green-400">
                        <CheckCircle className="size-10" />
                    </div>
                    <h2 className="text-2xl font-bold text-text-primary mb-2">Account Created!</h2>
                    <p className="text-text-secondary">Please check your email to verify your account. Redirecting to login...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="bg-bg-base font-body min-h-screen flex items-center justify-center p-4 antialiased transition-colors duration-300 text-text-primary">
            <SEO
                title="Create Account"
                description="Join WeTalk today! Create an account to connect with friends and explore new horizons."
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
            `}</style>
            <div className="bg-bg-surface rounded-2xl shadow-2xl overflow-hidden w-full max-w-5xl flex flex-col md:flex-row min-h-[650px] transition-colors duration-300 border border-border-default">

                {/* Left Side (Image) */}
                <div className="relative w-full md:w-5/12 hidden md:flex flex-col justify-center items-center text-white p-12 overflow-hidden bg-[#1a1a1a]">
                    <div className="absolute inset-0 z-0">
                        <img
                            alt="Abstract background"
                            className="w-full h-full object-cover opacity-80 animate-subtle-zoom"
                            src="https://lh3.googleusercontent.com/aida-public/AB6AXuDNxkSEEYxpwcnyPkscsW9A45IbDetTSqKmu_P2R0Xj_Wx_5W5pXYanEqzdD-IKWRrmyEDEQAVgALN2zLo2QdrPaCJ8mzSkwa2GoP2cxNVBwnbni1Q89WK441bXQtoXedMMO-UFvZ3VJqG_-BzpqXvtRvwWmxfY6Az_fwpuz9XjSMqoZFqYZnhq2cNRkij2qb1bJyJLrx0K__lJKS1zBXYEj7TgqEvKzu-X3wN5AMlc4km0PZvXwo_d8uPDPRpZfbystLmO35Bly2Ll"
                            fetchpriority="high"
                            width="500"
                            height="650"
                        />
                        <div className="absolute inset-0 bg-brand-primary/60 backdrop-blur-[2px]"></div>
                        <div className="absolute top-10 left-10 w-24 h-24 bg-white/10 rounded-full blur-xl"></div>
                        <div className="absolute bottom-20 right-10 w-32 h-32 bg-accent-gold/20 rounded-full blur-2xl"></div>
                    </div>
                    <div className="relative z-10 w-full h-full flex flex-col justify-between">
                        <div className="text-left">
                            <div className="bg-white/10 w-10 h-10 rounded-lg flex items-center justify-center backdrop-blur-sm border border-white/20 mb-8">
                                <LayoutGrid className="text-white size-6" />
                            </div>
                        </div>
                        <div className="flex flex-col justify-center items-center h-full text-center space-y-4 backdrop-blur-sm bg-black/30 rounded-2xl p-8 border border-white/10 shadow-lg">
                            <h1 className="text-4xl lg:text-5xl font-bold tracking-tight text-white font-display animate-in fade-in slide-in-from-bottom-8 duration-1000">Let's Get <br />Started!</h1>
                            <p className="text-white/80 text-sm max-w-xs mx-auto mt-2 animate-in fade-in slide-in-from-bottom-8 duration-1000 delay-200">Join our community and explore new horizons with just a few clicks.</p>
                        </div>
                        <div className="w-full flex justify-center pt-8">
                            <div className="h-1 w-16 bg-white/30 rounded-full"></div>
                        </div>
                    </div>
                </div>

                {/* Right Side (Form) */}
                <div className="w-full md:w-7/12 p-8 md:p-12 lg:p-16 flex flex-col justify-center relative bg-bg-surface transition-colors duration-300">
                    <button
                        onClick={toggleTheme}
                        className="absolute top-6 right-6 p-2 rounded-full text-text-secondary hover:bg-bg-subtle transition-colors focus:outline-none focus:ring-2 focus:ring-brand-primary z-20"
                        title="Toggle Theme"
                    >
                        {isDarkMode ? <Sun className="size-6" /> : <Moon className="size-6" />}
                    </button>

                    <div className="max-w-md mx-auto w-full">
                        <div className="mb-8">
                            <h2 className="text-3xl font-bold text-text-primary mb-2 font-display">Create Account</h2>
                            <p className="text-text-secondary text-sm">Please enter your details to sign up.</p>
                        </div>

                        {error && (
                            <div className="mb-6 p-4 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 flex items-center gap-3 text-red-600 dark:text-red-400 text-sm">
                                <AlertCircle className="size-5 shrink-0" />
                                <span>{error}</span>
                            </div>
                        )}

                        <form onSubmit={handleSubmit} className="space-y-5">
                            <div className="flex flex-col sm:flex-row gap-4">
                                <div className="w-full">
                                    <label htmlFor="first_name" className="block text-xs font-semibold text-text-secondary mb-1">First Name</label>
                                    <input
                                        id="first_name"
                                        name="first_name"
                                        type="text"
                                        required
                                        value={formData.first_name}
                                        onChange={handleChange}
                                        placeholder="Enter your first name"
                                        className="w-full px-4 py-3 rounded-lg bg-bg-base border border-border-default text-text-primary placeholder-text-tertiary focus:outline-none focus:ring-2 focus:ring-brand-primary focus:border-transparent transition-shadow text-sm"
                                    />
                                </div>
                                <div className="w-full">
                                    <label htmlFor="last_name" className="block text-xs font-semibold text-text-secondary mb-1">Last Name</label>
                                    <input
                                        id="last_name"
                                        name="last_name"
                                        type="text"
                                        required
                                        value={formData.last_name}
                                        onChange={handleChange}
                                        placeholder="Enter your last name"
                                        className="w-full px-4 py-3 rounded-lg bg-bg-base border border-border-default text-text-primary placeholder-text-tertiary focus:outline-none focus:ring-2 focus:ring-brand-primary focus:border-transparent transition-shadow text-sm"
                                    />
                                </div>
                            </div>

                            <div>
                                <label htmlFor="username" className="block text-xs font-semibold text-text-secondary mb-1">Username</label>
                                <input
                                    id="username"
                                    name="username"
                                    type="text"
                                    required
                                    value={formData.username}
                                    onChange={handleChange}
                                    placeholder="Choose a username"
                                    className="w-full px-4 py-3 rounded-lg bg-bg-base border border-border-default text-text-primary placeholder-text-tertiary focus:outline-none focus:ring-2 focus:ring-brand-primary focus:border-transparent transition-shadow text-sm"
                                />
                            </div>

                            <div>
                                <label htmlFor="email" className="block text-xs font-semibold text-text-secondary mb-1">Email</label>
                                <input
                                    id="email"
                                    name="email"
                                    type="email"
                                    required
                                    value={formData.email}
                                    onChange={handleChange}
                                    placeholder="Enter your email"
                                    className="w-full px-4 py-3 rounded-lg bg-bg-base border border-border-default text-text-primary placeholder-text-tertiary focus:outline-none focus:ring-2 focus:ring-brand-primary focus:border-transparent transition-shadow text-sm"
                                />
                            </div>

                            <div>
                                <label htmlFor="password" className="block text-xs font-semibold text-text-secondary mb-1">Password</label>
                                <div className="relative">
                                    <input
                                        id="password"
                                        name="password"
                                        type={showPassword ? "text" : "password"}
                                        required
                                        value={formData.password}
                                        onChange={handleChange}
                                        placeholder="Create password"
                                        className="w-full px-4 py-3 rounded-lg bg-bg-base border border-border-default text-text-primary placeholder-text-tertiary focus:outline-none focus:ring-2 focus:ring-brand-primary focus:border-transparent transition-shadow text-sm pr-10"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword(!showPassword)}
                                        className="absolute inset-y-0 right-0 flex items-center pr-3 text-text-tertiary hover:text-text-primary focus:outline-none"
                                        aria-label={showPassword ? "Hide password" : "Show password"}
                                    >
                                        {showPassword ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
                                    </button>
                                </div>
                                <p className="text-[10px] text-text-tertiary mt-1 text-right">Must be at least 8 characters.</p>
                            </div>


                            <button
                                type="submit"
                                disabled={loading}
                                className="w-full bg-brand-primary hover:bg-brand-mid text-white font-bold py-3 px-4 rounded-lg shadow-lg hover:shadow-brand-primary/20 transition-all duration-200 transform active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
                            >
                                {loading ? (
                                    <Loader2 className="size-5 animate-spin" />
                                ) : (
                                    "Create Account"
                                )}
                            </button>
                        </form>

                        <div className="mt-8 text-center text-xs">
                            <p className="text-text-secondary">
                                Already have an account?{' '}
                                <Link to="/login" className="font-semibold text-brand-mid hover:text-brand-primary transition-colors">
                                    Log in
                                </Link>
                            </p>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default Signup;
