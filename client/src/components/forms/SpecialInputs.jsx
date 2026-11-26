// client/src/components/forms/SpecialInputs.jsx
import React from 'react';
import Input from './Input';

export const DateInput = React.forwardRef(({ ...props }, ref) => (
  <Input ref={ref} type="date" {...props} />
));
DateInput.displayName = 'DateInput';

export const NumberInput = React.forwardRef(({ min, max, step = 1, ...props }, ref) => (
  <Input ref={ref} type="number" min={min} max={max} step={step} {...props} />
));
NumberInput.displayName = 'NumberInput';

export const FileInput = React.forwardRef(({
  label,
  error,
  helperText,
  accept,
  id,
  required = false,
  className: _className = '',
  disabled = false,
  onChange,
  ...props
}, ref) => {
  const generatedId = React.useId();
  const inputId = id || generatedId;

  return (
    <div className="flex flex-col gap-1 w-full">
      {label && (
        <label htmlFor={inputId} className="text-xs sm:text-sm font-medium text-slate-700 select-none">
          {label}
          {required && <span className="ml-1 text-red-600" aria-hidden="true">*</span>}
        </label>
      )}

      <input
        ref={ref}
        id={inputId}
        type="file"
        accept={accept}
        disabled={disabled}
        onChange={onChange}
        className="block w-full text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-primary-50 file:text-primary-700 hover:file:bg-primary-100 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        {...props}
      />

      {error && <p className="text-xs text-red-600 font-medium mt-0.5">{error}</p>}
      {helperText && !error && <p className="text-xs text-slate-500 mt-0.5">{helperText}</p>}
    </div>
  );
});
FileInput.displayName = 'FileInput';
