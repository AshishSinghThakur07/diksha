// client/src/components/data-display/FeedbackDisplay.jsx
import React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const EmptyState = ({
  icon,
  title,
  description,
  action,
  className = '',
  ...props
}) => (
  <div className={twMerge('text-center py-12 px-4 rounded-xl border border-dashed border-slate-300 bg-slate-50/50 flex flex-col items-center justify-center', className)} {...props}>
    {icon ? (
      <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mb-3 text-2xl">
        {icon}
      </div>
    ) : (
      <div className="w-12 h-12 rounded-full bg-primary-50 text-primary-600 flex items-center justify-center mb-3">
        <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
        </svg>
      </div>
    )}
    <h3 className="text-base font-semibold text-slate-900 mb-1">{title}</h3>
    {description && <p className="text-sm text-slate-500 max-w-sm mb-4">{description}</p>}
    {action && <div>{action}</div>}
  </div>
);

export const Skeleton = ({ className = '', rounded = 'rounded-md', ...props }) => (
  <div
    className={twMerge(clsx('animate-pulse bg-slate-200/80', rounded, className))}
    {...props}
  />
);

export const Divider = ({ label, className = '', orientation = 'horizontal', ...props }) => {
  if (orientation === 'vertical') {
    return <div className={twMerge('inline-block w-px self-stretch bg-slate-200 mx-2', className)} {...props} />;
  }

  if (label) {
    return (
      <div className={twMerge('flex items-center my-4', className)} {...props}>
        <div className="flex-grow border-t border-slate-200" />
        <span className="px-3 text-xs uppercase tracking-wider font-semibold text-slate-400 select-none">{label}</span>
        <div className="flex-grow border-t border-slate-200" />
      </div>
    );
  }

  return <hr className={twMerge('border-t border-slate-200 my-4', className)} {...props} />;
};
