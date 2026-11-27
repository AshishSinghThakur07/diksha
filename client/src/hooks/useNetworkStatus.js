// client/src/hooks/useNetworkStatus.js
// Network & actual server reachability tracker with reconnect detection (Module 23).

import { useState, useEffect, useCallback } from 'react';

export const checkActualConnectivity = async () => {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch('/api/health', { method: 'GET', cache: 'no-store', signal: controller.signal });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
};

export const useNetworkStatus = () => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
      ? navigator.onLine
      : true
  );
  const [isReconnecting, setIsReconnecting] = useState(false);

  const verifyOnline = useCallback(async () => {
    setIsReconnecting(true);
    const reachable = await checkActualConnectivity();
    setIsOnline(reachable);
    setIsReconnecting(false);
    return reachable;
  }, []);

  useEffect(() => {
    const handleOnline = () => {
      verifyOnline();
    };
    const handleOffline = () => {
      setIsReconnecting(false);
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [verifyOnline]);

  return isOnline;
};

export const useNetworkDetails = () => {
  const [state, setState] = useState({
    isOnline: typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' ? navigator.onLine : true,
    isReconnecting: false,
  });

  const recheck = useCallback(async () => {
    setState((prev) => ({ ...prev, isReconnecting: true }));
    const ok = await checkActualConnectivity();
    setState({ isOnline: ok, isReconnecting: false });
    return ok;
  }, []);

  useEffect(() => {
    const onOnline = () => {
      recheck();
    };
    const onOffline = () => {
      setState({ isOnline: false, isReconnecting: false });
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [recheck]);

  return { ...state, recheck };
};

export default useNetworkStatus;
