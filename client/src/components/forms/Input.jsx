// client/src/components/forms/Input.jsx
import React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const Input = React.forwardRef(({
  label,
  error,
  helperText,
  className = '',
  id,
  required = false,
  leftIcon = null,
  rightIcon = null,
  disabled = false,
  ...props
}, ref) => {
  const generatedId = React.useId();
  const inputId = id || generatedId;

  return (
    <div className="flex flex-col gap-1 w-full">
      {label && (
        <label htmlFor={inputId} className="text-xs sm:text-sm font-medium text-slate-700 select-none">
          {label}
          {required && <span className="ml-1 text-red-500" aria-hidden="true">*</span>}
        </label>
      )}

      <div className="relative flex items-center">
        {leftIcon && (
          <div className="absolute left-3 text-slate-400 pointer-events-none flex items-center">
            {leftIcon}
          </div>
        )}

        <input
          ref={ref}
          id={inputId}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-required={required || undefined}
          aria-describedby={error ? `${inputId}-error` : helperText ? `${inputId}-helper` : undefined}
          className={twMerge(clsx(
            'block min-h-10 w-full rounded-[var(--ui-radius-control)] border px-3 py-2 text-base text-ink sm:text-sm',
            'placeholder:text-slate-400 bg-white transition-colors duration-150',
            'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-0',
            leftIcon && 'pl-9',
            rightIcon && 'pr-9',
            error
              ? 'border-red-400 bg-red-50/30 text-red-900 focus-visible:border-red-500 focus-visible:ring-red-400'
              : 'border-slate-300 focus-visible:border-primary-500 focus-visible:ring-primary-500',
            disabled && 'cursor-not-allowed bg-slate-100 text-slate-400 border-slate-200 select-none',
            className
          ))}
          {...props}
        />

        {rightIcon && (
          <div className="absolute right-2 text-slate-400 flex items-center">
            {rightIcon}
          </div>
        )}
      </div>

      {error && (
        <p id={`${inputId}-error`} className="text-xs text-red-600 font-medium mt-0.5 flex items-center gap-1">
          <svg aria-hidden="true" className="w-3.5 h-3.5 shrink-0" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
          </svg>
          {error}
        </p>
      )}

      {helperText && !error && (
        <p id={`${inputId}-helper`} className="text-xs text-slate-500 mt-0.5">
          {helperText}
        </p>
      )}
    </div>
  );
});

Input.displayName = 'Input';
export default Input;
