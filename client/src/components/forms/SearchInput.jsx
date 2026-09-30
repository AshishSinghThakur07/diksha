// client/src/components/forms/SearchInput.jsx
import React from 'react';
import Input from './Input';

export const SearchInput = React.forwardRef(({
  placeholder = 'Search...',
  onClear,
  value,
  ...props
}, ref) => {
  return (
    <Input
      ref={ref}
      type="search"
      value={value}
      placeholder={placeholder}
      leftIcon={
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
      }
      rightIcon={
        value && onClear ? (
          <button
            type="button"
            onClick={onClear}
            className="text-slate-400 hover:text-slate-600 focus:outline-none p-1"
            aria-label="Clear search"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        ) : null
      }
      {...props}
    />
  );
});

SearchInput.displayName = 'SearchInput';
export default SearchInput;
