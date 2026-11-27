// client/src/components/feedback/NetworkStatus.jsx
// Live network status + reconnect synchronization trigger (Module 23).

import React, { useEffect, useRef } from 'react';
import { RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useNetworkDetails } from '../../hooks/useNetworkStatus';
import { useOfflineMaterials } from '../../hooks/useOfflineMaterials';

export const NetworkStatus = () => {
  const queryClient = useQueryClient();
  const { isOnline, isReconnecting, recheck } = useNetworkDetails();
  const { syncStatus, lastSyncedAt, revalidateWithServer } = useOfflineMaterials();
  const wasOfflineRef = useRef(!isOnline);

  useEffect(() => {
    if (!isOnline) {
      wasOfflineRef.current = true;
      return;
    }
    if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
      revalidateWithServer();
      queryClient.invalidateQueries({ queryKey: ['learning-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['learning-library'] });
    }
  }, [isOnline, revalidateWithServer, queryClient]);

  if (isReconnecting || syncStatus === 'syncing') {
    return (
      <span className="hidden md:inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
        <RefreshCw className="h-3 w-3 animate-spin" />
        Syncing
      </span>
    );
  }

  if (!isOnline) {
    return (
      <button
        type="button"
        onClick={recheck}
        title="Offline — click to recheck connectivity"
        className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
      >
        <WifiOff className="h-3 w-3" />
        Offline
      </button>
    );
  }

  return (
    <span
      title={lastSyncedAt ? `Last synced ${new Date(lastSyncedAt).toLocaleTimeString('en-IN')}` : 'Connected'}
      className="hidden md:inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-semibold text-emerald-700"
    >
      <Wifi className="h-3 w-3" />
      Online
    </span>
  );
};

export default NetworkStatus;
