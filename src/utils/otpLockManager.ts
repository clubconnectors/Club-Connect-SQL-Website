/**
 * Unified OTP Lock Manager
 * Matches the mobile app's security rules:
 * - 15s resend button cooldown
 * - 5 max resends per flow
 * - 15-minute persistent lockout across browser sessions
 * - 3 max incorrect OTP attempts with remaining-tries warnings
 */

export interface OtpLockState {
    isLocked: boolean;
    lockSecondsLeft: number;
    canResend: boolean;
    resendSecondsLeft: number;
    resendCount: number;
    remainingAttempts: number;
}

const RESEND_COOLDOWN_SECONDS = 15;
const MAX_RESENDS = 5;
const LOCKOUT_MINUTES = 15;
const MAX_ATTEMPTS = 3;

class OtpLockManagerClass {
    private getKeys(flow: string) {
        return {
            resendExpiry: `otp_${flow}_resend_expiry`,
            resendCount: `otp_${flow}_resend_count`,
            lockoutExpiry: `otp_${flow}_lockout_expiry`,
            failedAttempts: `otp_${flow}_failed_attempts`,
        };
    }

    /**
     * Get current timing, rate limit, and lockout state for a flow
     */
    getState(flow: string): OtpLockState {
        if (typeof window === 'undefined' || !window.localStorage) {
            return {
                isLocked: false,
                lockSecondsLeft: 0,
                canResend: true,
                resendSecondsLeft: 0,
                resendCount: 0,
                remainingAttempts: MAX_ATTEMPTS,
            };
        }

        const keys = this.getKeys(flow);
        const now = Date.now();

        // 1. Check persistent lockout (15 minutes)
        const lockoutExpiryStr = localStorage.getItem(keys.lockoutExpiry);
        let isLocked = false;
        let lockSecondsLeft = 0;

        if (lockoutExpiryStr) {
            const lockoutExpiry = parseInt(lockoutExpiryStr, 10);
            if (lockoutExpiry > now) {
                isLocked = true;
                lockSecondsLeft = Math.ceil((lockoutExpiry - now) / 1000);
            } else {
                // Expired: reset lockout and count
                localStorage.removeItem(keys.lockoutExpiry);
                localStorage.removeItem(keys.resendCount);
            }
        }

        // 2. Check resend cooldown (15 seconds)
        let canResend = !isLocked;
        let resendSecondsLeft = 0;
        const resendExpiryStr = localStorage.getItem(keys.resendExpiry);

        if (resendExpiryStr && !isLocked) {
            const resendExpiry = parseInt(resendExpiryStr, 10);
            if (resendExpiry > now) {
                canResend = false;
                resendSecondsLeft = Math.ceil((resendExpiry - now) / 1000);
            } else {
                localStorage.removeItem(keys.resendExpiry);
            }
        }

        const resendCount = parseInt(localStorage.getItem(keys.resendCount) || '0', 10);
        const failedAttempts = parseInt(localStorage.getItem(keys.failedAttempts) || '0', 10);
        const remainingAttempts = Math.max(0, MAX_ATTEMPTS - failedAttempts);

        return {
            isLocked,
            lockSecondsLeft,
            canResend,
            resendSecondsLeft,
            resendCount,
            remainingAttempts,
        };
    }

    /**
     * Record an OTP resend action
     */
    recordResend(flow: string): OtpLockState {
        const keys = this.getKeys(flow);
        const now = Date.now();
        let resendCount = parseInt(localStorage.getItem(keys.resendCount) || '0', 10);
        resendCount += 1;
        localStorage.setItem(keys.resendCount, resendCount.toString());

        // Reaching max resends triggers 15-minute lock
        if (resendCount >= MAX_RESENDS) {
            const lockoutExpiry = now + LOCKOUT_MINUTES * 60 * 1000;
            localStorage.setItem(keys.lockoutExpiry, lockoutExpiry.toString());
            localStorage.removeItem(keys.resendExpiry);
        } else {
            // Set 15-second resend cooldown
            const resendExpiry = now + RESEND_COOLDOWN_SECONDS * 1000;
            localStorage.setItem(keys.resendExpiry, resendExpiry.toString());
        }

        // Reset failed attempts when a new OTP is requested
        localStorage.removeItem(keys.failedAttempts);

        return this.getState(flow);
    }

    /**
     * Record an incorrect OTP attempt
     */
    recordFailedAttempt(flow: string): { remainingAttempts: number; isExhausted: boolean } {
        const keys = this.getKeys(flow);
        let failedAttempts = parseInt(localStorage.getItem(keys.failedAttempts) || '0', 10);
        failedAttempts += 1;
        localStorage.setItem(keys.failedAttempts, failedAttempts.toString());

        const remaining = Math.max(0, MAX_ATTEMPTS - failedAttempts);
        const isExhausted = failedAttempts >= MAX_ATTEMPTS;

        if (isExhausted) {
            // Clear attempts on exhaustion so user must request a new code
            localStorage.removeItem(keys.failedAttempts);
        }

        return {
            remainingAttempts: remaining,
            isExhausted,
        };
    }

    /**
     * Lock the flow manually (e.g., if server responds with HTTP 429)
     */
    lockFlow(flow: string, minutes: number = LOCKOUT_MINUTES): void {
        const keys = this.getKeys(flow);
        const lockoutExpiry = Date.now() + minutes * 60 * 1000;
        localStorage.setItem(keys.lockoutExpiry, lockoutExpiry.toString());
        localStorage.removeItem(keys.resendExpiry);
    }

    /**
     * Reset failed attempts count
     */
    resetAttempts(flow: string): void {
        const keys = this.getKeys(flow);
        localStorage.removeItem(keys.failedAttempts);
    }

    /**
     * Reset the entire flow upon successful verification
     */
    resetFlow(flow: string): void {
        const keys = this.getKeys(flow);
        localStorage.removeItem(keys.resendExpiry);
        localStorage.removeItem(keys.resendCount);
        localStorage.removeItem(keys.lockoutExpiry);
        localStorage.removeItem(keys.failedAttempts);
    }
}

export const OtpLockManager = new OtpLockManagerClass();
