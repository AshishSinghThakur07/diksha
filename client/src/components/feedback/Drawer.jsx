import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { twMerge } from 'tailwind-merge';
import { useDialogFocus } from './useDialogFocus';

const sizes = { sm: 'max-w-xs', md: 'max-w-md', lg: 'max-w-xl' };

export function Drawer({ isOpen, onClose, title, children, position = 'right', size = 'md', className = '' }) {
  const focus = useDialogFocus();
  if (!isOpen) return null;

  return (
    <Dialog.Root open onOpenChange={(next) => { if (!next) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 motion-safe:animate-fadeIn" />
        <Dialog.Content {...focus} aria-describedby={undefined} className={twMerge(
          'fixed inset-y-0 z-50 flex w-full flex-col border-line bg-white shadow-elevated focus:outline-none',
          position === 'left' ? 'left-0 border-r motion-safe:animate-drawerLeft' : 'right-0 border-l motion-safe:animate-drawerRight',
          sizes[size], className,
        )}>
          <div className="flex min-h-16 items-center justify-between gap-4 border-b border-line px-5 py-3 sm:px-6">
            <Dialog.Title className={title ? 'min-w-0 text-lg font-semibold text-ink' : 'sr-only'}>{title || 'Panel'}</Dialog.Title>
            <Dialog.Close type="button" aria-label="Close drawer" className="ml-auto grid h-10 w-10 shrink-0 place-items-center rounded-lg text-muted hover:bg-canvas focus-ring">
              <X aria-hidden="true" size={20} />
            </Dialog.Close>
          </div>
          <div className="custom-scrollbar flex-1 overflow-y-auto overscroll-y-contain p-4 sm:p-6">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
