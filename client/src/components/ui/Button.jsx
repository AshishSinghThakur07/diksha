// client/src/components/ui/Button.jsx
import React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

const variants = {
  primary:   'bg-primary-600 text-white hover:bg-primary-700 active:bg-primary-800 shadow-sm focus-visible:ring-primary-500 disabled:bg-primary-300',
  secondary: 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 hover:text-slate-900 active:bg-slate-100 shadow-sm focus-visible:ring-slate-400 disabled:bg-slate-50 disabled:text-slate-400',
  outline:   'bg-transparent text-primary-700 border border-primary-600 hover:bg-primary-50 active:bg-primary-100 focus-visible:ring-primary-500 disabled:border-primary-200 disabled:text-primary-300',
  ghost:     'bg-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900 active:bg-slate-200 focus-visible:ring-slate-400 disabled:text-slate-300',
  danger:    'bg-red-600 text-white hover:bg-red-700 active:bg-red-800 shadow-sm focus-visible:ring-red-500 disabled:bg-red-300',
  success:   'bg-green-600 text-white hover:bg-green-700 active:bg-green-800 shadow-sm focus-visible:ring-green-500 disabled:bg-green-300',
};

const sizes = {
  sm: 'px-2.5 py-1.5 text-xs font-semibold gap-1.5 rounded-md min-h-[36px]',
  md: 'px-3.5 py-2 text-sm font-semibold gap-2 rounded-[var(--ui-radius-control)] min-h-[40px]',
  lg: 'px-5 py-2.5 text-base font-medium gap-2.5 rounded-xl min-h-[44px]',
};

export const Button = React.forwardRef(({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  isLoading = false,
  disabled = false,
  leftIcon = null,
  rightIcon = null,
  type = 'button',
  ...props
}, ref) => {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      className={twMerge(clsx(
        'inline-flex items-center justify-center font-medium select-none',
        'transition-[color,background-color,border-color,box-shadow,transform] duration-150 ease-out motion-safe:active:translate-y-px',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-surface',
        'disabled:cursor-not-allowed disabled:opacity-60',
        variants[variant],
        sizes[size],
        className
      ))}
      {...props}
    >
      {isLoading ? (
        <>
          <svg className="h-4 w-4 animate-spin text-current" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" aria-hidden="true">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          <span>{children}</span>
        </>
      ) : (
        <>
          {leftIcon && <span className="inline-flex shrink-0">{leftIcon}</span>}
          {children}
          {rightIcon && <span className="inline-flex shrink-0">{rightIcon}</span>}
        </>
      )}
    </button>
  );
});

Button.displayName = 'Button';
export default Button;
