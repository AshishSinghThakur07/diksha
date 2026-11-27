// client/src/components/feedback/OfflineBanner.jsx
import React from 'react';
import { Link } from 'react-router-dom';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';

export const OfflineBanner = () => {
  const isOnline = useNetworkStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-amber-600 text-white px-4 py-2 text-xs sm:text-sm font-medium flex flex-wrap items-center justify-center gap-2 shadow-md sticky top-0 z-50 animate-slideDown select-none"
    >
      <svg className="w-4 h-4 shrink-0 animate-pulse" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 5.636a9 9 0 010 12.728m0 0l-2.829-2.829m2.829 2.829L21 21M15.536 8.464a5 5 0 010 7.072m0 0l-2.829-2.829m-4.243 4.243a9 9 0 01-5.657-2.828m0 0l2.829-2.829m-2.829 2.829L3 21m3.536-12.536a5 5 0 015.657 2.828" />
      </svg>
      <span>You are currently offline. Saved learning materials remain available.</span>
      <Link to="/dashboard/learn/offline" className="underline font-semibold hover:text-amber-100">
        Open Offline Library →
      </Link>
    </div>
  );
};

export default OfflineBanner;
