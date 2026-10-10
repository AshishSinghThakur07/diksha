// client/src/components/forms/Textarea.jsx
import React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const Textarea = React.forwardRef(({
  label,
  error,
  helperText,
  id,
  required = false,
  rows = 4,
  className = '',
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
          {required && <span className="ml-1 text-red-600" aria-hidden="true">*</span>}
        </label>
      )}

      <textarea
        ref={ref}
        id={inputId}
        rows={rows}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        aria-required={required || undefined}
        className={twMerge(clsx(
          'block w-full rounded-lg border px-3 py-2 text-sm text-slate-900',
          'placeholder:text-slate-400 bg-white transition-colors duration-150',
          'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-0',
          error
            ? 'border-red-400 bg-red-50/30 text-red-900 focus-visible:border-red-500 focus-visible:ring-red-400'
            : 'border-slate-300 focus-visible:border-primary-500 focus-visible:ring-primary-500',
          disabled && 'cursor-not-allowed bg-slate-100 text-slate-400 border-slate-200',
          className
        ))}
        {...props}
      />

      {error && <p className="text-xs text-red-600 font-medium mt-0.5">{error}</p>}
      {helperText && !error && <p className="text-xs text-slate-500 mt-0.5">{helperText}</p>}
    </div>
  );
});

Textarea.displayName = 'Textarea';
export default Textarea;
