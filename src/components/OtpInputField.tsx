import React, { useRef, useEffect } from 'react';

interface OtpInputFieldProps {
    value: string;
    onChange: (value: string) => void;
    length?: number;
    disabled?: boolean;
    hasError?: boolean;
    isSuccess?: boolean;
    autoFocus?: boolean;
}

export const OtpInputField: React.FC<OtpInputFieldProps> = ({
    value,
    onChange,
    length = 6,
    disabled = false,
    hasError = false,
    isSuccess = false,
    autoFocus = true,
}) => {
    const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

    // Split value into individual digits
    const digits = Array.from({ length }, (_, index) => value[index] || '');

    useEffect(() => {
        if (autoFocus && inputRefs.current[0] && !disabled) {
            inputRefs.current[0]?.focus();
        }
    }, [autoFocus, disabled]);

    const handleChange = (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value;
        // Keep only the last character entered if user types fast
        const digit = val.replace(/\D/g, '').slice(-1);

        const newDigits = [...digits];
        newDigits[index] = digit;
        const newValue = newDigits.join('');
        onChange(newValue);

        // Move to next input if digit entered
        if (digit && index < length - 1) {
            inputRefs.current[index + 1]?.focus();
        }
    };

    const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Backspace') {
            if (!digits[index] && index > 0) {
                // Focus and clear previous input
                inputRefs.current[index - 1]?.focus();
                const newDigits = [...digits];
                newDigits[index - 1] = '';
                onChange(newDigits.join(''));
            }
        } else if (e.key === 'ArrowLeft' && index > 0) {
            inputRefs.current[index - 1]?.focus();
        } else if (e.key === 'ArrowRight' && index < length - 1) {
            inputRefs.current[index + 1]?.focus();
        }
    };

    const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
        e.preventDefault();
        const pasteData = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, length);
        if (!pasteData) return;

        onChange(pasteData);
        // Focus the input matching paste length or last input
        const focusIndex = Math.min(pasteData.length, length - 1);
        inputRefs.current[focusIndex]?.focus();
    };

    return (
        <div
            className={`flex items-center justify-center gap-2 sm:gap-3 transition-transform ${
                hasError ? 'animate-otpShake' : ''
            } ${isSuccess ? 'animate-otpSuccess' : ''}`}
        >
            {Array.from({ length }).map((_, index) => {
                const isCurrentDigitFilled = !!digits[index];
                return (
                    <input
                        key={index}
                        ref={(el) => (inputRefs.current[index] = el)}
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={1}
                        value={digits[index]}
                        disabled={disabled}
                        onChange={(e) => handleChange(index, e)}
                        onKeyDown={(e) => handleKeyDown(index, e)}
                        onPaste={handlePaste}
                        className={`w-11 h-13 sm:w-12 sm:h-14 text-center text-xl sm:text-2xl font-bold font-mono rounded-xl border-2 transition-all outline-none select-none ${
                            hasError
                                ? 'border-red-500 bg-red-50/50 dark:bg-red-950/20 text-red-600 dark:text-red-400 focus:ring-2 focus:ring-red-400/30'
                                : isSuccess
                                ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400 focus:ring-2 focus:ring-emerald-400/30'
                                : isCurrentDigitFilled
                                ? 'border-blue-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-white focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20'
                        } disabled:opacity-50 disabled:cursor-not-allowed`}
                    />
                );
            })}
        </div>
    );
};

export default OtpInputField;
