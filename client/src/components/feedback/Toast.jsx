import { createContext, useContext } from 'react';
import { Toaster, toast as sonner } from 'sonner';
import { useAppearance } from '../../context/AppearanceContext';

const ToastContext = createContext(null);
const styles = ['success', 'error', 'warning', 'info'];

function addToast(input, type = 'info') {
  const entry = typeof input === 'object' && input !== null ? input : { message: input, type };
  const { title, message, duration = 4000 } = entry;
  const variant = entry.variant || entry.type;
  const options = { description: title ? message : undefined, duration: duration > 0 ? duration : Infinity };
  return styles.includes(variant) ? sonner[variant](title || message, options) : sonner(title || message, options);
}

const api = {
  addToast,
  removeToast: sonner.dismiss,
  show: (message, options) => addToast({ message, ...options }),
  ...Object.fromEntries(styles.map((variant) => [variant, (message, options) => addToast({ message, variant, ...options })])),
};

export function ToastProvider({ children }) {
  const { theme } = useAppearance();
  return (
    <ToastContext.Provider value={api}>
      {children}
      <Toaster theme={theme} position="bottom-right" closeButton
        toastOptions={{ style: { background: 'rgb(var(--ui-surface))', color: 'rgb(var(--ui-900))',
          borderColor: 'rgb(var(--ui-200))', borderRadius: 'var(--ui-radius-panel)', boxShadow: 'var(--ui-shadow-hover)' } }} />
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used within a ToastProvider');
  return context;
}
