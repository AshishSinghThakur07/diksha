// client/src/components/data-display/Avatar.jsx
import React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const Avatar = ({
  src,
  alt = '',
  name = '',
  size = 'md',
  status = null,
  className = '',
  ...props
}) => {
  const [imageError, setImageError] = React.useState(false);

  const sizes = {
    sm: 'h-8 w-8 text-xs',
    md: 'h-10 w-10 text-sm',
    lg: 'h-12 w-12 text-base',
    xl: 'h-16 w-16 text-lg font-semibold',
  };

  const getInitials = (n) => {
    if (!n) return '?';
    const parts = n.trim().split(/\s+/);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return n.slice(0, 2).toUpperCase();
  };

  return (
    <div className={twMerge('relative inline-block shrink-0', className)} {...props}>
      <div
        className={twMerge(clsx(
          'rounded-full overflow-hidden flex items-center justify-center font-medium select-none',
          'bg-gradient-to-tr from-primary-700 to-primary-500 text-white border-2 border-white shadow-sm',
          sizes[size]
        ))}
      >
        {src && !imageError ? (
          <img
            src={src}
            alt={alt || name}
            onError={() => setImageError(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <span aria-hidden="true">{getInitials(name)}</span>
        )}
      </div>

      {status && (
        <span
          className={clsx(
            'absolute bottom-0 right-0 block rounded-full ring-2 ring-white',
            size === 'sm' ? 'h-2 w-2' : 'h-2.5 w-2.5',
            status === 'online' && 'bg-green-500',
            status === 'offline' && 'bg-slate-400',
            status === 'busy' && 'bg-red-500',
            status === 'away' && 'bg-amber-500'
          )}
        />
      )}
    </div>
  );
};

export const AvatarGroup = ({ children, max = 4, className = '', ...props }) => {
  const childrenArray = React.Children.toArray(children);
  const visible = childrenArray.slice(0, max);
  const excess = childrenArray.length - max;

  return (
    <div className={twMerge('flex items-center -space-x-2.5 overflow-hidden', className)} {...props}>
      {visible}
      {excess > 0 && (
        <div className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-white bg-slate-100 text-xs font-semibold text-slate-600 shadow-sm">
          +{excess}
        </div>
      )}
    </div>
  );
};
