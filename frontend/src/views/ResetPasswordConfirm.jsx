"use client";
import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from '../lib/react-router-dom';
import axios from '../api/axios';
import SEO from '../components/SEO';
import { Lock, Loader2, CheckCircle } from 'lucide-react';

const ResetPasswordConfirm = () => {
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const [passwords, setPasswords] = useState({ new_password: '', confirm_password: '' });
    const [loading, setLoading] = useState(false);
    const [success, setSuccess] = useState(false);
    const [error, setError] = useState('');

    const email = searchParams.get('email');
    const token = searchParams.get('token');

    useEffect(() => {
        if (!email || !token) {
            setError('Invalid password reset link.');
        }
    }, [email, token]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (passwords.new_password !== passwords.confirm_password) {
            setError("Passwords don't match");
            return;
        }

        setLoading(true);
        setError('');

        try {
            await axios.post('/auth/users/password_reset/confirm', {
                email: email,
                new_password: passwords.new_password,
                token: token
            });
            setSuccess(true);
            setTimeout(() => navigate('/login'), 3000);
        } catch (err) {
            setError(err.response?.data?.detail || 'Failed to reset password.');
        } finally {
            setLoading(false);
        }
    };

    if (success) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-bg-base p-4">
                <div className="max-w-md w-full bg-bg-surface border border-border-default/50 rounded-3xl shadow-xl p-8 text-center">
                    <div className="size-16 bg-green-100 dark:bg-green-900/30 rounded-full flex items-center justify-center mx-auto mb-6">
                        <CheckCircle className="size-8 text-green-600 dark:text-green-400" />
                    </div>
                    <h2 className="text-2xl font-display font-bold text-text-primary mb-2">Password Reset!</h2>
                    <p className="text-text-secondary mb-6">
                        Your password has been successfully updated. Redirecting to login...
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen flex items-center justify-center bg-bg-base p-4 font-body">
            <SEO
                title="Reset Password"
                description="Securely reset your WeTalk password and get back to connecting with your friends."
            />
            <div className="max-w-md w-full bg-bg-surface border border-border-default/50 rounded-3xl shadow-xl p-8">
                <h2 className="text-3xl font-display font-bold text-text-primary mb-2 text-center">New Password</h2>
                <p className="text-text-secondary mb-8 text-sm text-center">
                    Create a new password for your account.
                </p>

                {error && (
                    <div className="p-4 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 text-sm rounded-xl mb-6">
                        {error}
                    </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-6">
                    <div>
                        <label htmlFor="new_password" className="block text-sm font-bold text-text-secondary mb-2">New Password</label>
                        <div className="relative">
                            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 size-5 text-text-muted" />
                            <input
                                id="new_password"
                                type="password"
                                required
                                value={passwords.new_password}
                                onChange={(e) => setPasswords({ ...passwords, new_password: e.target.value })}
                                className="w-full pl-10 pr-4 py-3 bg-bg-base border border-border-default rounded-xl focus:ring-2 focus:ring-brand-primary/50 outline-none transition-all text-text-primary"
                                placeholder="••••••••"
                            />
                        </div>
                    </div>

                    <div>
                        <label htmlFor="confirm_password" className="block text-sm font-bold text-text-secondary mb-2">Confirm Password</label>
                        <div className="relative">
                            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 size-5 text-text-muted" />
                            <input
                                id="confirm_password"
                                type="password"
                                required
                                value={passwords.confirm_password}
                                onChange={(e) => setPasswords({ ...passwords, confirm_password: e.target.value })}
                                className="w-full pl-10 pr-4 py-3 bg-bg-base border border-border-default rounded-xl focus:ring-2 focus:ring-brand-primary/50 outline-none transition-all text-text-primary"
                                placeholder="••••••••"
                            />
                        </div>
                    </div>

                    <button
                        type="submit"
                        disabled={loading || !email || !token}
                        className="w-full py-4 bg-brand-primary text-white rounded-full font-display font-bold shadow-lg shadow-brand-primary/20 hover:scale-[1.02] active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed flex justify-center items-center text-lg"
                    >
                        {loading ? <Loader2 className="animate-spin size-5" /> : 'Reset Password'}
                    </button>
                </form>
            </div>
        </div>
    );
};

export default ResetPasswordConfirm;