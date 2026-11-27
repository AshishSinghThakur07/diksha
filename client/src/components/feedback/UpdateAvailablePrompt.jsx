// client/src/components/feedback/UpdateAvailablePrompt.jsx
// Registers the single DIKSHA service worker via virtual:pwa-register and prompts users on update (Module 23).

import React, { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { registerSW } from 'virtual:pwa-register';
import { useLearningStore } from '../../store/learningStore';

export const UpdateAvailablePrompt = () => {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [updateFn, setUpdateFn] = useState(null);
  const setSwUpdate = useLearningStore((s) => s.setSwUpdate);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return undefined;

    try {
      const updateSW = registerSW({
        immediate: true,
        onNeedRefresh() {
          setNeedRefresh(true);
          setUpdateFn(() => updateSW);
          setSwUpdate(true, () => updateSW(true));
        },
        onRegisterError() {
          // Graceful fallback: app remains functional online without SW
        },
      });
      setUpdateFn(() => updateSW);
    } catch {
      // Ignore SW init errors in unsupported/test contexts
    }

    return undefined;
  }, [setSwUpdate]);

  if (!needRefresh) return null;

  const handleUpdate = () => {
    if (typeof updateFn === 'function') {
      updateFn(true);
    } else {
      window.location.reload();
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 max-w-sm rounded-xl border border-primary-200 bg-white p-4 shadow-xl"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-100 text-primary-700 shrink-0">
          <RefreshCw className="h-4 w-4" />
        </div>
        <div className="flex-1 min-w-0">
          <h4 className="text-xs sm:text-sm font-semibold text-slate-900">App Update Available</h4>
          <p className="mt-0.5 text-xs text-slate-600">
            A newer version of DIKSHA is ready. Refresh to load the latest learning tools and security fixes.
          </p>
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={handleUpdate}
              className="rounded-lg bg-primary-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary-700"
            >
              Update Now
            </button>
            <button
              type="button"
              onClick={() => setNeedRefresh(false)}
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100"
            >
              Later
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setNeedRefresh(false)}
          aria-label="Dismiss update notification"
          className="text-slate-400 hover:text-slate-600 p-1"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};

export default UpdateAvailablePrompt;
