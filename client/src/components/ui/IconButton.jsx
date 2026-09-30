// client/src/components/ui/IconButton.jsx
import React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

const variants = {
  primary:   'bg-primary-600 text-white hover:bg-primary-700 active:bg-primary-800 shadow-sm focus-visible:ring-primary-500 disabled:bg-primary-300',
  secondary: 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 hover:text-slate-900 active:bg-slate-100 shadow-sm focus-visible:ring-slate-400 disabled:bg-slate-50 disabled:text-slate-400',
  ghost:     'bg-transparent text-slate-500 hover:bg-slate-100 hover:text-slate-900 active:bg-slate-200 focus-visible:ring-slate-400 disabled:text-slate-300',
  danger:    'bg-red-50 text-red-600 hover:bg-red-100 active:bg-red-200 focus-visible:ring-red-500 disabled:text-red-300',
};

const sizes = {
  sm: 'h-8 w-8 text-sm rounded-md',
  md: 'h-10 w-10 text-base rounded-lg',
  lg: 'h-12 w-12 text-lg rounded-xl',
};

export const IconButton = React.forwardRef(({
  icon,
  children,
  ariaLabel,
  variant = 'ghost',
  size = 'md',
  className = '',
  disabled = false,
  isLoading = false,
  type = 'button',
  ...props
}, ref) => {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={ariaLabel}
      title={ariaLabel}
      disabled={disabled || isLoading}
      className={twMerge(clsx(
        'inline-flex items-center justify-center transition-colors duration-150',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2',
        'disabled:cursor-not-allowed disabled:opacity-50',
        variants[variant],
        sizes[size],
        className
      ))}
      {...props}
    >
      {isLoading ? (
        <svg className="h-4 w-4 animate-spin text-current" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
      ) : (
        icon || children
      )}
    </button>
  );
});

IconButton.displayName = 'IconButton';
export default IconButton;
