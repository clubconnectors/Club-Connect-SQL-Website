import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Mail, ArrowRight, CheckCircle, AlertCircle, Lock, Eye, EyeOff, RotateCcw, KeyRound } from 'lucide-react';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { Page } from '../types/page';
import api from '../lib/api';
import OtpInputField from './OtpInputField';
import { OtpLockManager } from '../utils/otpLockManager';

interface ForgotPasswordModalProps {
    isOpen: boolean;
    onClose: () => void;
    initialEmail?: string;
    onNavigate?: (page: Page) => void;
}

type Step = 'EMAIL' | 'OTP' | 'NEW_PASSWORD' | 'SUCCESS';

export default function ForgotPasswordModal({ isOpen, onClose, initialEmail = '', onNavigate }: ForgotPasswordModalProps) {
    const [step, setStep] = useState<Step>('EMAIL');
    const [email, setEmail] = useState(initialEmail);
    const [otp, setOtp] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showNewPassword, setShowNewPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);

    const [isLoading, setIsLoading] = useState(false);
    const [errorMessage, setErrorMessage] = useState('');
    const [userNotFound, setUserNotFound] = useState(false);

    // Animations & timer states
    const [isShake, setIsShake] = useState(false);
    const [isOtpSuccess, setIsOtpSuccess] = useState(false);
    const [lockState, setLockState] = useState(() => OtpLockManager.getState('forgot-password'));

    useBodyScrollLock(isOpen);

    // Reset or initialize when modal opens
    useEffect(() => {
        if (isOpen) {
            setEmail(initialEmail);
            setStep('EMAIL');
            setOtp('');
            setNewPassword('');
            setConfirmPassword('');
            setErrorMessage('');
            setUserNotFound(false);
            setIsShake(false);
            setIsOtpSuccess(false);
            setLockState(OtpLockManager.getState('forgot-password'));
        }
    }, [isOpen, initialEmail]);

    // Live countdown timer for 15s resend & 15m lockout
    useEffect(() => {
        if (!isOpen) return;

        const interval = setInterval(() => {
            setLockState(OtpLockManager.getState('forgot-password'));
        }, 1000);

        return () => clearInterval(interval);
    }, [isOpen]);

    if (!isOpen) return null;

    // Trigger error shake animation
    const triggerShake = (msg: string) => {
        setErrorMessage(msg);
        setIsShake(true);
        setTimeout(() => setIsShake(false), 500);
    };

    // Step 0: Request OTP by Email
    const handleSendEmail = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmedEmail = email.trim().toLowerCase();
        if (!trimmedEmail) return;

        if (lockState.isLocked) {
            triggerShake(`Too many attempts. Locked for ${Math.ceil(lockState.lockSecondsLeft / 60)} minutes.`);
            return;
        }

        setIsLoading(true);
        setErrorMessage('');
        setUserNotFound(false);

        try {
            await api.post('/auth/forgot-password', { email: trimmedEmail });
            OtpLockManager.recordResend('forgot-password');
            setLockState(OtpLockManager.getState('forgot-password'));
            setStep('OTP');
            setOtp('');
        } catch (error: any) {
            console.error('Forgot password error:', error);
            const status = error.response?.status;
            const data = error.response?.data;

            if (status === 429) {
                OtpLockManager.lockFlow('forgot-password', 15);
                setLockState(OtpLockManager.getState('forgot-password'));
                triggerShake('Too many OTP requests. Please try again after 15 minutes.');
            } else if (status === 404 || data?.code === 'USER_NOT_FOUND') {
                setUserNotFound(true);
            } else {
                triggerShake(data?.message || 'Failed to send verification code. Please try again.');
            }
        } finally {
            setIsLoading(false);
        }
    };

    // Resend OTP
    const handleResendOtp = async () => {
        if (!lockState.canResend || isLoading) return;

        setIsLoading(true);
        setErrorMessage('');

        try {
            await api.post('/auth/forgot-password', { email: email.trim().toLowerCase() });
            OtpLockManager.recordResend('forgot-password');
            setLockState(OtpLockManager.getState('forgot-password'));
            setOtp('');
        } catch (error: any) {
            console.error('Resend OTP error:', error);
            if (error.response?.status === 429) {
                OtpLockManager.lockFlow('forgot-password', 15);
                setLockState(OtpLockManager.getState('forgot-password'));
                triggerShake('Too many OTP requests. Please try again after 15 minutes.');
            } else {
                triggerShake(error.response?.data?.message || 'Failed to resend code.');
            }
        } finally {
            setIsLoading(false);
        }
    };

    // Step 1: Verify 6-digit OTP
    const handleVerifyOtp = async (e: React.FormEvent) => {
        e.preventDefault();
        if (otp.length !== 6) {
            triggerShake('Please enter all 6 digits of the verification code');
            return;
        }

        setIsLoading(true);
        setErrorMessage('');

        try {
            await api.post('/auth/verify-reset-token', {
                token: otp,
                email: email.trim().toLowerCase(),
            });

            // Success animation
            setIsOtpSuccess(true);
            OtpLockManager.resetAttempts('forgot-password');
            setTimeout(() => {
                setStep('NEW_PASSWORD');
                setIsOtpSuccess(false);
            }, 600);
        } catch (error: any) {
            console.error('Verify OTP error:', error);
            const errData = error.response?.data;
            const errMsg = errData?.message || '';
            const errCode = errData?.code || '';

            if (errCode === 'OTP_EXPIRED' || (errMsg.toLowerCase().includes('expired') && !errMsg.toLowerCase().includes('invalid'))) {
                triggerShake('Code has expired after 10 minutes. Please request a new one.');
                setStep('EMAIL');
            } else {
                const { remainingAttempts, isExhausted } = OtpLockManager.recordFailedAttempt('forgot-password');
                setLockState(OtpLockManager.getState('forgot-password'));

                if (errCode === 'OTP_EXHAUSTED' || isExhausted) {
                    setStep('EMAIL');
                    triggerShake('Too many incorrect attempts. Please request a new code.');
                } else {
                    triggerShake(`Invalid verification code. ${remainingAttempts} ${remainingAttempts === 1 ? 'try' : 'tries'} remaining.`);
                }
            }
        } finally {
            setIsLoading(false);
        }
    };

    // Step 2: Set New Password
    const handleResetPassword = async (e: React.FormEvent) => {
        e.preventDefault();

        if (newPassword.length < 6) {
            triggerShake('Password must be at least 6 characters long');
            return;
        }

        if (newPassword !== confirmPassword) {
            triggerShake('Passwords do not match');
            return;
        }

        setIsLoading(true);
        setErrorMessage('');

        try {
            await api.post('/auth/reset-password', {
                token: otp,
                email: email.trim().toLowerCase(),
                password: newPassword,
            });

            OtpLockManager.resetFlow('forgot-password');
            setStep('SUCCESS');

            setTimeout(() => {
                onClose();
                if (onNavigate) {
                    onNavigate('login');
                }
            }, 2500);
        } catch (error: any) {
            console.error('Reset password error:', error);
            triggerShake(error.response?.data?.message || 'Failed to update password. Please try again.');
        } finally {
            setIsLoading(false);
        }
    };

    return typeof document !== 'undefined' ? createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
            <div className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-md shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden animate-modalSlide">
                {/* Header */}
                <div className="flex items-center justify-between p-6 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center text-blue-600 dark:text-blue-400">
                            <KeyRound className="w-5 h-5" />
                        </div>
                        <div>
                            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Reset Password</h2>
                            <p className="text-xs text-slate-500">
                                {step === 'EMAIL' && 'Step 1 of 3: Verification'}
                                {step === 'OTP' && 'Step 2 of 3: Enter Code'}
                                {step === 'NEW_PASSWORD' && 'Step 3 of 3: New Password'}
                                {step === 'SUCCESS' && 'Completed'}
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Content */}
                <div className="p-6">
                    {/* Error Banner */}
                    {errorMessage && (
                        <div className="mb-4 flex items-start gap-2.5 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 p-3.5 rounded-xl text-sm font-medium animate-fadeIn">
                            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                            <span>{errorMessage}</span>
                        </div>
                    )}

                    {/* Step: SUCCESS */}
                    {step === 'SUCCESS' ? (
                        <div className="text-center py-6 animate-fadeIn">
                            <div className="w-16 h-16 bg-emerald-100 dark:bg-emerald-900/30 rounded-full flex items-center justify-center mx-auto mb-4 text-emerald-600 dark:text-emerald-400 animate-otpSuccess">
                                <CheckCircle className="w-9 h-9" />
                            </div>
                            <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">Password Reset Successful!</h3>
                            <p className="text-slate-600 dark:text-slate-400 text-sm">
                                Your account password has been updated. Redirecting to login...
                            </p>
                        </div>
                    ) : userNotFound ? (
                        /* User Not Found State */
                        <div className="text-center py-4 animate-fadeIn">
                            <div className="w-14 h-14 bg-amber-100 dark:bg-amber-900/30 rounded-full flex items-center justify-center mx-auto mb-3 text-amber-600 dark:text-amber-400">
                                <AlertCircle className="w-7 h-7" />
                            </div>
                            <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-1">No Account Found</h3>
                            <p className="text-slate-600 dark:text-slate-400 text-sm mb-6">
                                We couldn't find an account matching <br />
                                <span className="font-semibold text-slate-800 dark:text-slate-200">{email}</span>
                            </p>
                            <div className="flex gap-3">
                                <button
                                    type="button"
                                    onClick={() => setUserNotFound(false)}
                                    className="flex-1 py-3 px-4 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                                >
                                    Try Again
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        onClose();
                                        onNavigate?.('signUp');
                                    }}
                                    className="flex-1 py-3 px-4 bg-blue-600 text-white font-bold rounded-xl hover:bg-blue-700 transition-colors flex items-center justify-center gap-2"
                                >
                                    Create Account
                                    <ArrowRight className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    ) : step === 'EMAIL' ? (
                        /* STEP 0: Email Input */
                        <form onSubmit={handleSendEmail} className="space-y-5 animate-fadeIn">
                            <p className="text-sm text-slate-600 dark:text-slate-400">
                                Enter your registered college email address and we'll send you a 6-digit verification code.
                            </p>

                            <div>
                                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                                    College Email
                                </label>
                                <div className="relative">
                                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                                    <input
                                        type="email"
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                        placeholder="your.name@walchandsangli.ac.in"
                                        required
                                        className="w-full pl-11 pr-4 py-3.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-slate-900 dark:text-white transition-all text-sm"
                                    />
                                </div>
                            </div>

                            <button
                                type="submit"
                                disabled={isLoading || lockState.isLocked}
                                className="w-full py-3.5 px-6 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-bold rounded-xl transition-all shadow-md flex items-center justify-center gap-2"
                            >
                                {isLoading ? (
                                    <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                ) : (
                                    <>
                                        <span>Send Verification Code</span>
                                        <ArrowRight className="w-4 h-4" />
                                    </>
                                )}
                            </button>
                        </form>
                    ) : step === 'OTP' ? (
                        /* STEP 1: 6-Digit OTP Input */
                        <form onSubmit={handleVerifyOtp} className="space-y-6 animate-fadeIn">
                            <div className="text-center">
                                <p className="text-sm text-slate-600 dark:text-slate-400">
                                    We sent a 6-digit code to <br />
                                    <span className="font-semibold text-slate-900 dark:text-white">{email}</span>
                                </p>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setStep('EMAIL');
                                        setOtp('');
                                        setErrorMessage('');
                                    }}
                                    className="text-xs text-blue-600 hover:underline mt-1 font-medium"
                                >
                                    Change email address
                                </button>
                            </div>

                            {/* 6-Digit Boxes */}
                            <div className="space-y-2">
                                <label className="block text-center text-xs font-bold uppercase tracking-wider text-slate-500">
                                    Enter 6-Digit Code
                                </label>
                                <OtpInputField
                                    value={otp}
                                    onChange={(newVal) => {
                                        setOtp(newVal);
                                        if (errorMessage) setErrorMessage('');
                                    }}
                                    hasError={isShake || !!errorMessage}
                                    isSuccess={isOtpSuccess}
                                    disabled={isLoading}
                                    autoFocus
                                />
                                {lockState.remainingAttempts > 0 && lockState.remainingAttempts < 3 && (
                                    <div className="flex items-center justify-center gap-1.5 text-xs font-semibold text-red-600 dark:text-red-400 mt-2">
                                        <AlertCircle className="w-3.5 h-3.5" />
                                        <span>{lockState.remainingAttempts === 1 ? '1 more try remaining' : `${lockState.remainingAttempts} more tries remaining`}</span>
                                    </div>
                                )}
                                <p className="text-center text-xs text-slate-400 mt-1">
                                    Valid for 10 minutes
                                </p>
                            </div>

                            {/* Verify Button */}
                            <button
                                type="submit"
                                disabled={isLoading || otp.length !== 6}
                                className="w-full py-3.5 px-6 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl transition-all shadow-md flex items-center justify-center gap-2"
                            >
                                {isLoading ? (
                                    <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                ) : (
                                    <span>Verify Code</span>
                                )}
                            </button>

                            {/* 15s Resend Countdown Section */}
                            <div className="text-center pt-1 border-t border-slate-100 dark:border-slate-800">
                                <p className="text-xs text-slate-500">
                                    Didn't receive the code?{' '}
                                    <button
                                        type="button"
                                        onClick={handleResendOtp}
                                        disabled={!lockState.canResend || isLoading}
                                        className={`font-semibold inline-flex items-center gap-1 transition-colors ${
                                            !lockState.canResend || isLoading
                                                ? 'text-slate-400 dark:text-slate-600 cursor-not-allowed'
                                                : 'text-blue-600 hover:text-blue-700 hover:underline'
                                        }`}
                                    >
                                        <RotateCcw className="w-3 h-3" />
                                        {lockState.isLocked
                                            ? `Locked (${Math.ceil(lockState.lockSecondsLeft / 60)}m)`
                                            : lockState.resendSecondsLeft > 0
                                            ? `Resend in ${lockState.resendSecondsLeft}s`
                                            : 'Resend Code'}
                                    </button>
                                </p>
                            </div>
                        </form>
                    ) : (
                        /* STEP 2: New Password Form */
                        <form onSubmit={handleResetPassword} className="space-y-4 animate-fadeIn">
                            <p className="text-sm text-slate-600 dark:text-slate-400">
                                Code verified! Create your new password (minimum 6 characters).
                            </p>

                            {/* New Password */}
                            <div>
                                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
                                    New Password
                                </label>
                                <div className="relative">
                                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                                    <input
                                        type={showNewPassword ? 'text' : 'password'}
                                        value={newPassword}
                                        onChange={(e) => setNewPassword(e.target.value)}
                                        placeholder="Enter new password"
                                        required
                                        minLength={6}
                                        className="w-full pl-11 pr-11 py-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-slate-900 dark:text-white transition-all text-sm"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowNewPassword(!showNewPassword)}
                                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                    >
                                        {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                    </button>
                                </div>
                            </div>

                            {/* Confirm Password */}
                            <div>
                                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
                                    Confirm New Password
                                </label>
                                <div className="relative">
                                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                                    <input
                                        type={showConfirmPassword ? 'text' : 'password'}
                                        value={confirmPassword}
                                        onChange={(e) => setConfirmPassword(e.target.value)}
                                        placeholder="Confirm new password"
                                        required
                                        minLength={6}
                                        className="w-full pl-11 pr-11 py-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-slate-900 dark:text-white transition-all text-sm"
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
                                disabled={isLoading}
                                className="w-full mt-2 py-3.5 px-6 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl transition-all shadow-md flex items-center justify-center gap-2"
                            >
                                {isLoading ? (
                                    <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                ) : (
                                    <span>Reset Password</span>
                                )}
                            </button>
                        </form>
                    )}
                </div>
            </div>
        </div>,
        document.body
    ) : null;
}
