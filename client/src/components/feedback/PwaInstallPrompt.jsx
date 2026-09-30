// client/src/components/feedback/PwaInstallPrompt.jsx
import React, { useState, useEffect } from 'react';

export const PwaInstallPrompt = () => {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isDismissed, setIsDismissed] = useState(false);

  useEffect(() => {
    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredPrompt(null);
    }
  };

  if (!deferredPrompt || isDismissed) return null;

  return (
    <div className="fixed bottom-4 left-4 z-40 max-w-sm rounded-xl bg-white p-4 shadow-xl border border-slate-200 animate-slideUp">
      <div className="flex items-start gap-3">
        <div className="h-9 w-9 rounded-lg bg-primary-600 text-white font-bold flex items-center justify-center shrink-0">
          D
        </div>
        <div className="flex-1">
          <h4 className="text-xs sm:text-sm font-semibold text-slate-900">Install DIKSHA App</h4>
          <p className="text-xs text-slate-500 mt-0.5">Install on your home screen for quick offline-ready coaching access.</p>
          <div className="mt-3 flex items-center gap-2">
            <button
              onClick={handleInstallClick}
              className="px-3 py-1.5 rounded-lg bg-primary-600 text-white text-xs font-semibold hover:bg-primary-700 transition-colors shadow-sm"
            >
              Install App
            </button>
            <button
              onClick={() => setIsDismissed(true)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:bg-slate-100 transition-colors"
            >
              Not now
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PwaInstallPrompt;
