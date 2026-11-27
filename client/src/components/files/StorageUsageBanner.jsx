// client/src/components/files/StorageUsageBanner.jsx
// Displays institute storage quota bar, near-limit warning, and category breakdown.

import React from 'react';
import { AlertTriangle, Database, RefreshCw } from 'lucide-react';
import { formatFileSize, getCategoryColor, getCategoryLabel, getQuotaBarColor } from '../../utils/filePresentation';

export const StorageUsageBanner = ({
  usage,
  loading = false,
  error = null,
  onReconcile,
  showBreakdown = true,
}) => {
  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm animate-pulse">
        <div className="h-4 w-40 rounded bg-slate-200 mb-3" />
        <div className="h-2 w-full rounded-full bg-slate-200" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        Failed to load storage usage: {error}
      </div>
    );
  }

  if (!usage) return null;

  const pct = Math.min(Math.round(usage.usagePercentage ?? 0), 100);
  const nearLimit = Boolean(usage.isNearLimit) || pct >= 85;
  const critical = pct >= 95 || Boolean(usage.isAtLimit);

  const nonZeroCategories = Array.isArray(usage.categoryBreakdown)
    ? usage.categoryBreakdown.filter((item) => item.usedBytes > 0)
    : [];

  return (
    <div
      className={`rounded-xl border p-4 shadow-sm space-y-3 ${
        critical ? 'border-red-300 bg-red-50' : nearLimit ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-white'
      }`}
    >
      {/* Title row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 text-slate-500" />
          <span className="text-sm font-semibold text-slate-700">Institute Storage Quota</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-500">
            {formatFileSize(usage.usedBytes)} / {formatFileSize(usage.quotaBytes)} ({usage.activeFileCount ?? 0} active files
            {usage.softDeletedFileCount > 0 ? `, ${usage.softDeletedFileCount} in trash` : ''})
          </span>
          {onReconcile && (
            <button
              type="button"
              onClick={onReconcile}
              className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 transition-colors"
            >
              <RefreshCw className="h-3 w-3" />
              Reconcile
            </button>
          )}
        </div>
      </div>

      {/* Progress bar */}
      <div className="space-y-1">
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
          <div
            className={`h-2.5 rounded-full transition-all duration-500 ${getQuotaBarColor(pct)}`}
            style={{ width: `${pct}%` }}
            role="progressbar"
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${pct}% of storage used`}
          />
        </div>
        <p className={`text-xs font-medium ${critical ? 'text-red-700' : nearLimit ? 'text-amber-700' : 'text-slate-500'}`}>
          {pct}% used · {formatFileSize(usage.remainingBytes)} remaining
          {nearLimit && !critical && ' — storage is nearly full'}
          {critical && ' — storage limit reached or critical'}
        </p>
      </div>

      {/* Warning banner */}
      {nearLimit && (
        <div className={`flex items-start gap-2 rounded-lg border p-3 ${critical ? 'border-red-200 bg-red-100' : 'border-amber-200 bg-amber-100'}`}>
          <AlertTriangle className={`h-4 w-4 shrink-0 mt-0.5 ${critical ? 'text-red-600' : 'text-amber-600'}`} />
          <p className={`text-xs ${critical ? 'text-red-700' : 'text-amber-700'}`}>
            {critical
              ? 'Storage is full or critical. New uploads may be blocked until files are deleted or the institute quota is increased.'
              : 'Storage is nearly full. Consider removing unused files or requesting a storage quota upgrade.'}
          </p>
        </div>
      )}

      {/* Category breakdown */}
      {showBreakdown && nonZeroCategories.length > 0 && (
        <div className="pt-1">
          <p className="text-xs font-medium text-slate-500 mb-2">Usage by category</p>
          <div className="flex flex-wrap gap-2">
            {nonZeroCategories.map((item) => (
              <div key={item.category} className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1">
                <span className={`inline-flex shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${getCategoryColor(item.category)}`}>
                  {getCategoryLabel(item.category)}
                </span>
                <span className="text-xs text-slate-600">
                  {formatFileSize(item.usedBytes)} ({item.sharePercentage}%)
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default StorageUsageBanner;
