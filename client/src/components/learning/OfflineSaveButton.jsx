// client/src/components/learning/OfflineSaveButton.jsx
import React from 'react';
import { CheckCircle2, DownloadCloud, Loader2, RefreshCw, Trash2, X } from 'lucide-react';
import { useOfflineMaterials } from '../../hooks/useOfflineMaterials';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';

export const OfflineSaveButton = ({ material }) => {
  const isOnline = useNetworkStatus();
  const {
    offlineItems,
    downloads,
    saveMaterialOffline,
    cancelOfflineDownload,
    removeSavedMaterial,
  } = useOfflineMaterials();

  if (!material || material.materialType !== 'file' || !material.file?.id) {
    return null;
  }

  const materialId = String(material._id);
  const dlState = downloads[materialId];
  const savedItem = offlineItems.find((i) => i.materialId === materialId);

  if (dlState?.status === 'downloading') {
    return (
      <div className="inline-flex items-center gap-1.5 rounded-lg border border-primary-200 bg-primary-50 px-2.5 py-1.5 text-xs font-medium text-primary-700">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        <span>Saving {dlState.progress}%</span>
        <button
          type="button"
          onClick={() => cancelOfflineDownload(materialId)}
          className="ml-1 rounded p-0.5 text-primary-700 hover:bg-primary-100"
          aria-label="Cancel offline download"
          title="Cancel"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  if (savedItem?.status === 'saved') {
    return (
      <div className="inline-flex items-center gap-1">
        <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
          Offline Ready
        </span>
        <button
          type="button"
          onClick={() => removeSavedMaterial(materialId)}
          className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
          aria-label="Remove offline copy"
          title="Remove offline copy"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  if (savedItem?.status === 'failed' || dlState?.status === 'failed') {
    return (
      <button
        type="button"
        disabled={!isOnline}
        onClick={() => saveMaterialOffline(material)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
      >
        <RefreshCw className="h-3.5 w-3.5" />
        Retry Offline Save
      </button>
    );
  }

  return (
    <button
      type="button"
      disabled={!isOnline}
      onClick={() => saveMaterialOffline(material)}
      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
      title={isOnline ? 'Save for offline reading' : 'Connect to internet to download'}
    >
      <DownloadCloud className="h-3.5 w-3.5 text-primary-600" />
      <span>Save Offline</span>
    </button>
  );
};

export default OfflineSaveButton;
