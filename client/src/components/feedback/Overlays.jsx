// client/src/components/feedback/Overlays.jsx
import React, { useState, useRef, useEffect } from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const Tooltip = ({ children, content, position = 'top', className = '' }) => {
  const [isVisible, setIsVisible] = useState(false);

  const positions = {
    top:    '-top-8 left-1/2 -translate-x-1/2',
    bottom: '-bottom-8 left-1/2 -translate-x-1/2',
    left:   'top-1/2 -left-2 -translate-x-full -translate-y-1/2',
    right:  'top-1/2 -right-2 translate-x-full -translate-y-1/2',
  };

  return (
    <div
      className="relative inline-flex items-center"
      onMouseEnter={() => setIsVisible(true)}
      onMouseLeave={() => setIsVisible(false)}
      onFocus={() => setIsVisible(true)}
      onBlur={() => setIsVisible(false)}
    >
      {children}
      {isVisible && content && (
        <div
          role="tooltip"
          className={twMerge(clsx(
            'absolute z-40 whitespace-nowrap rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white shadow-md pointer-events-none animate-fadeIn',
            positions[position],
            className
          ))}
        >
          {content}
        </div>
      )}
    </div>
  );
};

export const Popover = ({ trigger, children, className = '' }) => {
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div className="relative inline-block" ref={ref}>
      <div onClick={() => setIsOpen((prev) => !prev)}>
        {trigger}
      </div>
      {isOpen && (
        <div className={twMerge('absolute z-40 mt-2 min-w-[200px] rounded-xl border border-slate-200 bg-white p-4 shadow-xl animate-slideDown', className)}>
          {children}
        </div>
      )}
    </div>
  );
};

export const Dropdown = ({
  trigger,
  items = [],
  align = 'left',
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div className="relative inline-block" ref={ref}>
      <div onClick={() => setIsOpen((prev) => !prev)}>
        {trigger}
      </div>

      {isOpen && (
        <div
          className={twMerge(clsx(
            'absolute z-40 mt-1.5 w-48 rounded-xl border border-slate-200 bg-white py-1 shadow-lg animate-slideDown',
            align === 'right' ? 'right-0' : 'left-0',
            className
          ))}
        >
          {items.map((item, idx) => {
            if (item.divider) {
              return <hr key={idx} className="border-slate-100 my-1" />;
            }
            return (
              <button
                key={idx}
                type="button"
                disabled={item.disabled}
                onClick={() => {
                  item.onClick?.();
                  setIsOpen(false);
                }}
                className={clsx(
                  'w-full text-left px-4 py-2 text-xs sm:text-sm flex items-center gap-2.5 transition-colors',
                  item.danger
                    ? 'text-red-600 hover:bg-red-50'
                    : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900',
                  item.disabled && 'opacity-50 cursor-not-allowed'
                )}
              >
                {item.icon && <span className="w-4 h-4 shrink-0 text-slate-400">{item.icon}</span>}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
