// client/src/components/ui/ButtonGroup.jsx
import React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const ButtonGroup = ({ children, className = '', attached = true, ...props }) => {
  return (
    <div
      role="group"
      className={twMerge(clsx(
        'inline-flex items-center',
        attached && '[&>button]:rounded-none [&>button:first-child]:rounded-l-lg [&>button:last-child]:rounded-r-lg [&>button:not(:first-child)]:-ml-px',
        !attached && 'gap-2',
        className
      ))}
      {...props}
    >
      {children}
    </div>
  );
};

export default ButtonGroup;
