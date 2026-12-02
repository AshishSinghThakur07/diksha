// client/src/components/feedback/Overlays.jsx
import React, { useState, useRef, useEffect } from 'react';
import * as Menu from '@radix-ui/react-dropdown-menu';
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
      onKeyDown={(event) => { if (event.key === 'Escape') setIsVisible(false); }}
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
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger asChild>{trigger}</Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align={align === 'right' ? 'end' : 'start'} sideOffset={7} collisionPadding={12}
          className={twMerge('z-[60] min-w-48 rounded-xl border border-line bg-white p-1 shadow-elevated motion-safe:animate-slideDown', className)}>
          {items.map((item, index) => item.divider ? <Menu.Separator key={`divider-${index}`} className="my-1 h-px bg-line" /> : (
            <Menu.Item key={item.label} disabled={item.disabled} onSelect={() => item.onClick?.()}
              className={clsx('flex min-h-10 cursor-default items-center gap-2.5 rounded-lg px-3 text-sm outline-none data-[highlighted]:bg-canvas data-[highlighted]:text-ink data-[disabled]:opacity-50', item.danger ? 'font-semibold text-ink' : 'text-muted')}>
              {item.icon && <span aria-hidden="true" className="h-4 w-4 shrink-0">{item.icon}</span>}{item.label}
            </Menu.Item>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
};
