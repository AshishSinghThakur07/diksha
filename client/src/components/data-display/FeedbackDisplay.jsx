// client/src/components/data-display/FeedbackDisplay.jsx
import React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

const HEADINGS = { 1: 'h1', 2: 'h2', 3: 'h3', 4: 'h4' };

/**
 * `headingLevel` is the level of the title (default 3, as before). Use 1 when the state IS the page's content (it is then the page's
 * only heading) and 2 when it sits under the page's own h1, so the heading order never skips a level.
 */
export const EmptyState = ({
  icon,
  title,
  description,
  action,
  headingLevel = 3,
  className = '',
  ...props
}) => {
  const Heading = HEADINGS[headingLevel] || 'h3';
  return (
    <div className={twMerge('text-center py-12 px-4 rounded-xl border border-dashed border-slate-300 bg-slate-50/50 flex flex-col items-center justify-center', className)} {...props}>
      {icon ? (
        <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mb-3 text-2xl">
          {icon}
        </div>
      ) : (
        <div className="w-12 h-12 rounded-full bg-primary-50 text-primary-600 flex items-center justify-center mb-3">
          <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
          </svg>
        </div>
      )}
      <Heading className="text-base font-semibold text-slate-900 mb-1">{title}</Heading>
      {description && <p className="text-sm text-slate-500 max-w-sm mb-4">{description}</p>}
      {action && <div>{action}</div>}
    </div>
  );
};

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
