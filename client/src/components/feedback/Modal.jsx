// client/src/components/feedback/Modal.jsx
import React, { useId } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { useDialogFocus } from './useDialogFocus';

export const Modal = ({
  isOpen,
  onClose,
  title,
  children,
  footer,
  size = 'md',
  className = '',
  closeOnEsc = true,
  closeOnBackdrop = true,
  describedBy,
}) => {
  const focus = useDialogFocus();

  if (!isOpen) return null;

  const sizes = {
    sm: 'max-w-md',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
  };

  return (
    <Dialog.Root open onOpenChange={(next) => { if (!next) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 motion-safe:animate-fadeIn" />
        <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center p-4 sm:p-6">
          <Dialog.Content {...focus} aria-describedby={describedBy}
            onEscapeKeyDown={(event) => { if (!closeOnEsc) event.preventDefault(); }}
            onPointerDownOutside={(event) => { if (!closeOnBackdrop) event.preventDefault(); }}
            className={twMerge(clsx('pointer-events-auto flex max-h-[90dvh] w-full min-w-0 flex-col rounded-2xl border border-line bg-white shadow-elevated focus:outline-none motion-safe:animate-slideUp', sizes[size], className))}>
            {title ? (
              <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3 sm:px-6">
                <Dialog.Title className="text-lg font-semibold text-ink">{title}</Dialog.Title>
                <Dialog.Close type="button" aria-label="Close dialog" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-canvas focus-ring">
                  <X aria-hidden="true" size={18} />
                </Dialog.Close>
              </div>
            ) : <Dialog.Title className="sr-only">Dialog</Dialog.Title>}
            <div className="custom-scrollbar flex-1 overflow-y-auto p-5 sm:p-6">{children}</div>
            {footer && <div className="flex flex-wrap items-center justify-end gap-2.5 rounded-b-2xl border-t border-line bg-canvas px-5 py-3 sm:px-6">{footer}</div>}
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
};

export const ConfirmationDialog = ({
  isOpen,
  onClose,
  onConfirm,
  title = 'Confirm Action',
  message = 'Are you sure you want to proceed?',
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  isDangerous = false,
  isLoading = false,
}) => {
  const messageId = useId();
  return (
    <Modal
      describedBy={messageId}
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <button
            type="button"
            disabled={isLoading}
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-400 disabled:opacity-50"
          >
            {cancelText}
          </button>
          <button
            type="button"
            disabled={isLoading}
            onClick={onConfirm}
            className={clsx(
              'px-4 py-2 text-sm font-medium text-white rounded-lg focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:opacity-50 inline-flex items-center gap-2',
              isDangerous ? 'bg-red-600 hover:bg-red-700 focus:ring-red-500' : 'bg-primary-600 hover:bg-primary-700 focus:ring-primary-500'
            )}
          >
            {isLoading && (
              <svg className="w-4 h-4 animate-spin text-current" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
            )}
            {confirmText}
          </button>
        </>
      }
    >
      <p id={messageId} className="text-sm text-slate-600 leading-relaxed">{message}</p>
    </Modal>
  );
};
