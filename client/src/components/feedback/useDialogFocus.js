import { useRef } from 'react';

export function useDialogFocus() {
  const trigger = useRef(null);
  return {
    onOpenAutoFocus() { trigger.current = document.activeElement; },
    onCloseAutoFocus(event) {
      if (!trigger.current?.isConnected) return;
      event.preventDefault();
      trigger.current.focus({ preventScroll: true });
    },
  };
}
