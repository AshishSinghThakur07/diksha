// client/src/components/forms/Select.jsx
import React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const Select = React.forwardRef(({
  label,
  options = [],
  placeholder = 'Select an option',
  error,
  helperText,
  id,
  required = false,
  className = '',
  disabled = false,
  children,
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

      <div className="relative">
        <select
          ref={ref}
          id={inputId}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-required={required || undefined}
          aria-describedby={error ? `${inputId}-error` : helperText ? `${inputId}-helper` : undefined}
          className={twMerge(clsx(
            'block w-full appearance-none rounded-lg border px-3 py-2 pr-9 text-sm text-slate-900',
            'bg-white transition-colors duration-150',
            'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-0',
            error
              ? 'border-red-400 bg-red-50/30 text-red-900 focus-visible:border-red-500 focus-visible:ring-red-400'
              : 'border-slate-300 focus-visible:border-primary-500 focus-visible:ring-primary-500',
            disabled && 'cursor-not-allowed bg-slate-100 text-slate-400 border-slate-200',
            className
          ))}
          {...props}
        >
          {placeholder && <option value="" disabled>{placeholder}</option>}
          {children || options.map((opt) => {
            const val = typeof opt === 'object' ? opt.value : opt;
            const lbl = typeof opt === 'object' ? opt.label : opt;
            return <option key={val} value={val}>{lbl}</option>;
          })}
        </select>

        <div className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </div>
      </div>

      {error && <p id={`${inputId}-error`} className="text-xs text-red-600 font-medium mt-0.5">{error}</p>}
      {helperText && !error && <p id={`${inputId}-helper`} className="text-xs text-slate-500 mt-0.5">{helperText}</p>}
    </div>
  );
});

Select.displayName = 'Select';
export default Select;
