// client/src/components/forms/SelectionControls.jsx
import React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const Checkbox = React.forwardRef(({
  label,
  description,
  id,
  error,
  disabled = false,
  className = '',
  ...props
}, ref) => {
  const generatedId = React.useId();
  const inputId = id || generatedId;

  return (
    <div className="flex items-start gap-2.5">
      <div className="flex items-center h-5">
        <input
          ref={ref}
          id={inputId}
          type="checkbox"
          disabled={disabled}
          className={twMerge(clsx(
            'h-4 w-4 rounded border-slate-300 text-primary-600',
            'transition-colors duration-150 cursor-pointer',
            'focus:ring-2 focus:ring-primary-500 focus:ring-offset-0',
            disabled && 'cursor-not-allowed opacity-50',
            error && 'border-red-400',
            className
          ))}
          {...props}
        />
      </div>
      {(label || description) && (
        <div className="text-sm select-none">
          {label && (
            <label htmlFor={inputId} className={clsx('font-medium text-slate-800 cursor-pointer', disabled && 'opacity-60 cursor-not-allowed')}>
              {label}
            </label>
          )}
          {description && <p className="text-xs text-slate-500 mt-0.5">{description}</p>}
        </div>
      )}
    </div>
  );
});
Checkbox.displayName = 'Checkbox';

export const Radio = React.forwardRef(({
  label,
  description,
  id,
  disabled = false,
  className = '',
  ...props
}, ref) => {
  const generatedId = React.useId();
  const inputId = id || generatedId;

  return (
    <div className="flex items-start gap-2.5">
      <div className="flex items-center h-5">
        <input
          ref={ref}
          id={inputId}
          type="radio"
          disabled={disabled}
          className={twMerge(clsx(
            'h-4 w-4 border-slate-300 text-primary-600',
            'transition-colors duration-150 cursor-pointer',
            'focus:ring-2 focus:ring-primary-500 focus:ring-offset-0',
            disabled && 'cursor-not-allowed opacity-50',
            className
          ))}
          {...props}
        />
      </div>
      {(label || description) && (
        <div className="text-sm select-none">
          {label && (
            <label htmlFor={inputId} className={clsx('font-medium text-slate-800 cursor-pointer', disabled && 'opacity-60 cursor-not-allowed')}>
              {label}
            </label>
          )}
          {description && <p className="text-xs text-slate-500 mt-0.5">{description}</p>}
        </div>
      )}
    </div>
  );
});
Radio.displayName = 'Radio';

export const Switch = React.forwardRef(({
  label,
  description,
  id,
  checked = false,
  onChange,
  disabled = false,
  className = '',
  ...props
}, ref) => {
  const generatedId = React.useId();
  const inputId = id || generatedId;

  return (
    <div className="flex items-center justify-between gap-3">
      {(label || description) && (
        <div className="text-sm select-none flex flex-col">
          {label && <label htmlFor={inputId} className={clsx('font-medium text-slate-800 cursor-pointer', disabled && 'opacity-60 cursor-not-allowed')}>{label}</label>}
          {description && <span className="text-xs text-slate-500">{description}</span>}
        </div>
      )}
      <button
        ref={ref}
        id={inputId}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => !disabled && onChange && onChange(!checked)}
        className={twMerge(clsx(
          'relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent',
          'transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2',
          checked ? 'bg-primary-600' : 'bg-slate-200',
          disabled && 'opacity-50 cursor-not-allowed',
          className
        ))}
        {...props}
      >
        <span
          className={clsx(
            'pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transform ring-0',
            'transition duration-200 ease-in-out',
            checked ? 'translate-x-5' : 'translate-x-0'
          )}
        />
      </button>
    </div>
  );
});
Switch.displayName = 'Switch';
