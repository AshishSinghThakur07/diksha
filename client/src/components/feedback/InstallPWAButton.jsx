// client/src/components/feedback/InstallPWAButton.jsx
// Installability detection, standalone check, programmatic prompt & cross-browser guidance (Module 23).

import React, { useEffect, useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { Modal } from './Modal';
import { Button } from '../ui';

const isStandaloneMode = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)')?.matches || window.navigator?.standalone === true);

export const InstallPWAButton = () => {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [installed, setInstalled] = useState(isStandaloneMode);
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (installed) return null;

  const handleClick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setDeferredPrompt(null);
        setInstalled(true);
      }
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-primary-200 bg-primary-50 px-2.5 py-1.5 text-xs font-semibold text-primary-700 hover:bg-primary-100 transition-colors"
        title="Install DIKSHA App"
      >
        <Download className="h-3.5 w-3.5" />
        <span>Install App</span>
      </button>

      <Modal isOpen={showGuide} onClose={() => setShowGuide(false)} title="Install DIKSHA App" size="sm">
        <div className="space-y-3 text-sm text-slate-600">
          <div className="flex items-center gap-2 text-primary-700 font-semibold">
            <Smartphone className="h-5 w-5" />
            <span>Install on your device</span>
          </div>
          <p>
            Install DIKSHA to launch in standalone app mode and access saved offline study materials faster:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-xs">
            <li>
              <strong>Chrome / Edge (Desktop or Android):</strong> Click the browser address bar install icon or menu (⋮) → <em>Install DIKSHA</em>.
            </li>
            <li>
              <strong>Safari (iPhone / iPad):</strong> Tap the <strong>Share</strong> button, then select <strong>Add to Home Screen</strong>.
            </li>
          </ul>
          <div className="flex justify-end pt-2">
            <Button type="button" variant="primary" onClick={() => setShowGuide(false)}>
              Got it
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
};

export default InstallPWAButton;
