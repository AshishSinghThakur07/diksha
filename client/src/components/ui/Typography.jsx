// client/src/components/ui/Typography.jsx
import React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const PageTitle = ({ children, title, subtitle, className = '', actions, onRefresh, refreshing, ...props }) => (
  <div className={twMerge('flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6', className)} {...props}>
    <div className="min-w-0">
      <h1 className="break-words text-[1.65rem] font-semibold leading-tight tracking-tight text-ink sm:text-3xl">{children ?? title}</h1>
      {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
    </div>
    {(actions || onRefresh) && <div className="flex flex-wrap items-center gap-2.5">
      {actions}
      {onRefresh && <button type="button" disabled={refreshing} aria-busy={refreshing || undefined} onClick={onRefresh}
        className="min-h-9 rounded-lg border border-line bg-surface px-3 text-sm font-medium hover:bg-canvas focus-ring disabled:opacity-50">
        {refreshing ? 'Refreshing…' : 'Refresh'}
      </button>}
    </div>}
  </div>
);

export const SectionTitle = ({ children, subtitle, className = '', ...props }) => (
  <div className={twMerge('mb-4', className)} {...props}>
    <h2 className="text-lg sm:text-xl font-semibold text-slate-900 tracking-tight">{children}</h2>
    {subtitle && <p className="mt-0.5 text-xs sm:text-sm text-slate-500">{subtitle}</p>}
  </div>
);

export const Text = ({ children, variant = 'body', className = '', as = 'p', ...props }) => {
  const Component = as;
  const styles = {
    display:   'text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight',
    lead:      'text-lg sm:text-xl text-slate-600 font-normal leading-relaxed',
    body:      'text-sm sm:text-base text-slate-700 leading-normal',
    bodySmall: 'text-xs sm:text-sm text-slate-600',
    muted:     'text-xs sm:text-sm text-slate-500',
    code:      'font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded text-slate-800',
  };

  return (
    <Component className={twMerge(clsx(styles[variant], className))} {...props}>
      {children}
    </Component>
  );
};

export const Label = ({ children, required = false, htmlFor, className = '', ...props }) => (
  <label
    htmlFor={htmlFor}
    className={twMerge('block text-xs sm:text-sm font-medium text-slate-700 select-none mb-1.5', className)}
    {...props}
  >
    {children}
    {required && <span className="ml-1 text-red-500" aria-hidden="true">*</span>}
  </label>
);

export const Caption = ({ children, className = '', ...props }) => (
  <span className={twMerge('text-xs text-slate-400 font-medium', className)} {...props}>
    {children}
  </span>
);
