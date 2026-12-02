// client/src/components/ui/Containers.jsx
import React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const Container = ({ children, size = 'default', className = '', ...props }) => {
  const maxWidths = {
    sm:      'max-w-3xl',
    default: 'max-w-7xl',
    full:    'max-w-full',
  };

  return (
    <div className={twMerge(clsx('mx-auto w-full px-4 sm:px-6 lg:px-8', maxWidths[size], className))} {...props}>
      {children}
    </div>
  );
};

export const Card = ({ children, className = '', hover = false, ...props }) => {
  return (
    <div
      className={twMerge(clsx(
        'bg-white rounded-xl border border-line shadow-card',
        hover && 'transition-[border-color,box-shadow] duration-200 hover:shadow-card-hover hover:border-slate-300',
        className
      ))}
      {...props}
    >
      {children}
    </div>
  );
};

export const CardHeader = ({ children, className = '', ...props }) => (
  <div className={twMerge('px-5 py-4 border-b border-slate-100 flex items-center justify-between', className)} {...props}>
    {children}
  </div>
);

export const CardBody = ({ children, className = '', ...props }) => (
  <div className={twMerge('p-5 sm:p-6', className)} {...props}>
    {children}
  </div>
);

export const CardFooter = ({ children, className = '', ...props }) => (
  <div className={twMerge('px-5 py-3.5 bg-slate-50/80 border-t border-slate-100 rounded-b-xl flex items-center justify-between', className)} {...props}>
    {children}
  </div>
);

Card.Header = CardHeader;
Card.Body = CardBody;
Card.Footer = CardFooter;

export const Panel = ({ children, title, action, className = '', ...props }) => (
  <div className={twMerge('bg-slate-50 border border-slate-200 rounded-xl p-4 sm:p-5', className)} {...props}>
    {(title || action) && (
      <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-200/60">
        {title && <h3 className="text-sm font-semibold text-slate-800">{title}</h3>}
        {action && <div>{action}</div>}
      </div>
    )}
    {children}
  </div>
);

export const Section = ({ children, className = '', ...props }) => (
  <section className={twMerge('py-6 sm:py-8', className)} {...props}>
    {children}
  </section>
);
