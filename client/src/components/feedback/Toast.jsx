// client/src/components/feedback/Toast.jsx
import React, { createContext, useContext, useState, useCallback } from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

const ToastContext = createContext(null);

export const ToastProvider = ({ children }) => {
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback(({ title, message, variant = 'info', duration = 4000 }) => {
    const id = Date.now().toString() + Math.random().toString(36).slice(2, 6);
    setToasts((prev) => [...prev, { id, title, message, variant }]);

    if (duration > 0) {
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, duration);
    }
    return id;
  }, []);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = {
    show:    (msg, opts = {}) => addToast({ message: msg, ...opts }),
    success: (msg, opts = {}) => addToast({ message: msg, variant: 'success', ...opts }),
    error:   (msg, opts = {}) => addToast({ message: msg, variant: 'error', ...opts }),
    warning: (msg, opts = {}) => addToast({ message: msg, variant: 'warning', ...opts }),
    info:    (msg, opts = {}) => addToast({ message: msg, variant: 'info', ...opts }),
  };

  return (
    <ToastContext.Provider value={{ toast, removeToast }}>
      {children}
      {/* Toast Viewport */}
      <div role="region" aria-label="Notifications" className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none p-2 sm:p-0">
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.variant === 'error' ? 'alert' : 'status'}
            className={twMerge(clsx(
              'pointer-events-auto flex items-start gap-3 p-4 rounded-xl shadow-lg border text-sm',
              'transform transition-all duration-200 animate-slideUp bg-white',
              t.variant === 'success' && 'border-green-200 text-green-900',
              t.variant === 'error' && 'border-red-200 text-red-900',
              t.variant === 'warning' && 'border-amber-200 text-amber-900',
              t.variant === 'info' && 'border-sky-200 text-sky-900'
            ))}
          >
            <div className="flex-1">
              {t.title && <h5 className="font-semibold">{t.title}</h5>}
              <p className="text-slate-600 text-xs sm:text-sm mt-0.5">{t.message}</p>
            </div>
            <button
              onClick={() => removeToast(t.id)}
              aria-label="Dismiss notification"
              className="text-slate-400 hover:text-slate-600 p-0.5 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context.toast;
};
