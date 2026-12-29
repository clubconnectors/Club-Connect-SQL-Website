import { useState, useEffect } from 'react';
import { ArrowLeft, Lock, Eye, EyeOff, CheckCircle, AlertCircle, KeyRound, Mail } from 'lucide-react';
import { Page } from '../types/page';
import api from '../lib/api';
import OtpInputField from '../components/OtpInputField';
import { OtpLockManager } from '../utils/otpLockManager';

interface ResetPasswordPageProps {
    onNavigate: (page: Page) => void;
}

export default function ResetPasswordPage({ onNavigate }: ResetPasswordPageProps) {
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
    const [error, setError] = useState('');
    const [token, setToken] = useState('');
    const [email, setEmail] = useState('');
    const [isShake, setIsShake] = useState(false);

    // Get token and email from URL on mount (if user came from an email link)
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const tokenParam = params.get('token');
        const emailParam = params.get('email');

        if (tokenParam) setToken(tokenParam);
        if (emailParam) setEmail(decodeURIComponent(emailParam));
    }, []);

    const triggerShake = (msg: string) => {
        setError(msg);
        setIsShake(true);
        setTimeout(() => setIsShake(false), 500);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        const trimmedEmail = email.trim().toLowerCase();
        if (!trimmedEmail) {
            triggerShake('Please enter your college email');
            return;
        }

        if (!token || token.length !== 6) {
            triggerShake('Please enter a valid 6-digit verification code');
            return;
        }

        if (password.length < 6) {
            triggerShake('Password must be at least 6 characters');
            return;
        }

        if (password !== confirmPassword) {
            triggerShake('Passwords do not match');
            return;
        }

        setIsLoading(true);
        try {
            await api.post('/auth/reset-password', {
                token,
                email: trimmedEmail,
                password,
            });

            OtpLockManager.resetFlow('forgot-password');
            setStatus('success');

            // Clear URL params
            window.history.replaceState({}, document.title, window.location.pathname);

            // Redirect to login after 2.5 seconds
            setTimeout(() => {
                onNavigate('login');
            }, 2500);
        } catch (err: any) {
            console.error('Reset password error:', err);
            const errData = err.response?.data;
            const errMsg = errData?.message || 'Failed to reset password. Please try again.';
            const errCode = errData?.code || '';

            if (errCode === 'OTP_EXPIRED' || (errMsg.toLowerCase().includes('expired') && !errMsg.toLowerCase().includes('invalid'))) {
                triggerShake('Code has expired after 10 minutes. Please request a new one.');
            } else {
                const { remainingAttempts, isExhausted } = OtpLockManager.recordFailedAttempt('forgot-password');
                if (errCode === 'OTP_EXHAUSTED' || isExhausted) {
                    triggerShake('Too many incorrect attempts. Please request a new code.');
                } else {
                    triggerShake(`Invalid verification code. ${remainingAttempts} ${remainingAttempts === 1 ? 'try' : 'tries'} remaining.`);
                }
            }
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="min-h-screen flex items-center justify-center p-4">
            <div className="w-full max-w-md">
                <div className="bg-white/90 dark:bg-slate-900/90 backdrop-blur-md rounded-2xl shadow-xl border border-slate-200/60 dark:border-slate-700/40 overflow-hidden animate-modalSlide">
                    {/* Header */}
                    <div className="bg-[#002147] p-6 text-center">
                        <div className="w-16 h-16 bg-white/10 rounded-2xl flex items-center justify-center mx-auto mb-3">
                            <KeyRound className="w-8 h-8 text-blue-400" />
                        </div>
                        <h1 className="text-2xl font-bold text-white">Reset Password</h1>
                        <p className="text-blue-200 text-xs mt-1">Set a new password with your 6-digit verification code</p>
                    </div>

                    {/* Content */}
                    <div className="p-6">
                        {status === 'success' ? (
                            <div className="text-center py-6 animate-fadeIn">
                                <div className="w-16 h-16 bg-emerald-100 dark:bg-emerald-900/30 rounded-full flex items-center justify-center mx-auto mb-4 animate-otpSuccess">
                                    <CheckCircle className="w-8 h-8 text-emerald-600 dark:text-emerald-400" />
                                </div>
                                <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">Password Reset Successful!</h3>
                                <p className="text-slate-600 dark:text-slate-400 text-sm">
                                    Your password has been updated. Redirecting to login...
                                </p>
                            </div>
                        ) : (
                            <form onSubmit={handleSubmit} className="space-y-4 animate-fadeIn">
                                {error && (
                                    <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 p-3 rounded-xl text-sm font-medium flex items-center gap-2">
                                        <AlertCircle className="w-4 h-4 shrink-0" />
                                        <span>{error}</span>
                                    </div>
                                )}

                                {/* Email Field */}
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                                        College Email
                                    </label>
                                    <div className="relative">
                                        <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                                        <input
                                            type="email"
                                            value={email}
                                            onChange={(e) => setEmail(e.target.value)}
                                            placeholder="your.email@walchandsangli.ac.in"
                                            required
                                            className="w-full pl-10 pr-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-slate-900 dark:text-white text-sm"
                                        />
                                    </div>
                                </div>

                                {/* 6-Digit OTP Box */}
                                <div className="space-y-1.5 pt-1">
                                    <label className="block text-center text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                                        6-Digit Verification Code
                                    </label>
                                    <OtpInputField
                                        value={token}
                                        onChange={(newVal) => {
                                            setToken(newVal);
                                            if (error) setError('');
                                        }}
                                        hasError={isShake || !!error}
                                        disabled={isLoading}
                                        autoFocus={!token}
                                    />
                                    <p className="text-center text-xs text-slate-400">
                                        Code expires after 10 minutes
                                    </p>
                                </div>

                                {/* New Password */}
                                <div className="space-y-1 pt-2">
                                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                                        New Password
                                    </label>
                                    <div className="relative">
                                        <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                                        <input
                                            type={showPassword ? 'text' : 'password'}
                                            value={password}
                                            onChange={(e) => setPassword(e.target.value)}
                                            className="w-full pl-10 pr-10 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-slate-900 dark:text-white text-sm"
                                            placeholder="Minimum 6 characters"
                                            required
                                            minLength={6}
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPassword(!showPassword)}
                                            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                        >
                                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                        </button>
                                    </div>
                                </div>

                                {/* Confirm Password */}
                                <div className="space-y-1">
                                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                                        Confirm Password
                                    </label>
                                    <div className="relative">
                                        <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                                        <input
                                            type={showConfirmPassword ? 'text' : 'password'}
                                            value={confirmPassword}
                                            onChange={(e) => setConfirmPassword(e.target.value)}
                                            className="w-full pl-10 pr-10 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-slate-900 dark:text-white text-sm"
                                            placeholder="Re-enter new password"
                                            required
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                                            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                        >
                                            {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                        </button>
                                    </div>
                                </div>

                                <button
                                    type="submit"
                                    disabled={isLoading || token.length !== 6}
                                    className="w-full py-3.5 px-6 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl transition-all shadow-md flex items-center justify-center gap-2 mt-4"
                                >
                                    {isLoading ? (
                                        <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                    ) : (
                                        <>
                                            <KeyRound className="w-4 h-4" />
                                            Reset Password
                                        </>
                                    )}
                                </button>

                                <button
                                    type="button"
                                    onClick={() => onNavigate('login')}
                                    className="w-full flex items-center justify-center gap-2 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 transition-colors py-2 text-sm font-medium"
                                >
                                    <ArrowLeft className="w-4 h-4" />
                                    Back to Login
                                </button>
                            </form>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
