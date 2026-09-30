// client/src/components/data-display/Badges.jsx
import React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

const variants = {
  default: 'bg-slate-100 text-slate-800 border-slate-200',
  primary: 'bg-primary-50 text-primary-700 border-primary-200',
  success: 'bg-green-50 text-green-700 border-green-200',
  warning: 'bg-amber-50 text-amber-700 border-amber-200',
  error:   'bg-red-50 text-red-700 border-red-200',
  info:    'bg-sky-50 text-sky-700 border-sky-200',
};

export const Badge = ({ children, variant = 'default', size = 'md', dot = false, className = '', ...props }) => {
  const sizes = {
    sm: 'text-[11px] px-2 py-0.5 rounded-md font-medium',
    md: 'text-xs px-2.5 py-0.5 rounded-full font-medium',
    lg: 'text-sm px-3 py-1 rounded-full font-semibold',
  };

  return (
    <span
      className={twMerge(clsx(
        'inline-flex items-center gap-1.5 border select-none',
        variants[variant],
        sizes[size],
        className
      ))}
      {...props}
    >
      {dot && (
        <span
          className={clsx(
            'h-1.5 w-1.5 rounded-full',
            variant === 'success' && 'bg-green-500',
            variant === 'warning' && 'bg-amber-500',
            variant === 'error' && 'bg-red-500',
            variant === 'primary' && 'bg-primary-500',
            variant === 'info' && 'bg-sky-500',
            variant === 'default' && 'bg-slate-400'
          )}
        />
      )}
      {children}
    </span>
  );
};

export const StatusBadge = ({ status = 'active', className = '', ...props }) => {
  const map = {
    active:    { label: 'Active',    variant: 'success' },
    inactive:  { label: 'Inactive',  variant: 'default' },
    pending:   { label: 'Pending',   variant: 'warning' },
    suspended: { label: 'Suspended', variant: 'error' },
    archived:  { label: 'Archived',  variant: 'default' },
    trial:     { label: 'Trial',     variant: 'info' },
  };

  const current = map[status.toLowerCase()] || { label: status, variant: 'default' };

  return (
    <Badge variant={current.variant} dot className={className} {...props}>
      {current.label}
    </Badge>
  );
};
