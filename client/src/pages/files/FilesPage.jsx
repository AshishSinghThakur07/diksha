// client/src/pages/files/FilesPage.jsx
// /dashboard/files — File Management workspace (Module 21).

import React, { useCallback, useEffect, useState } from 'react';
import { HardDrive, RefreshCw, ShieldAlert } from 'lucide-react';
import { DashboardLayout } from '../../layouts';
import { PageTitle } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { FileManager, StorageUsageBanner } from '../../components/files';
import {
  cleanupOrphanFiles,
  getStorageUsage,
  listOrphanFiles,
  reconcileStorageUsage,
} from '../../services/fileService';
import { useToast } from '../../components/feedback/Toast';

const isAdmin = (role) => ['owner', 'admin', 'institute_admin', 'branch_admin'].includes(role);

export const FilesPage = () => {
  const { user } = useAuth();
  const { addToast } = useToast();
  const role = user?.role;
  const admin = isAdmin(role);

  const [usage, setUsage] = useState(null);
  const [usageLoading, setUsageLoading] = useState(false);
  const [usageError, setUsageError] = useState(null);
  const [reconciling, setReconciling] = useState(false);
  const [orphanCounts, setOrphanCounts] = useState(null);
  const [cleaningOrphans, setCleaningOrphans] = useState(false);

  const fetchAdminTelemetry = useCallback(async () => {
    if (!admin) return;
    setUsageLoading(true);
    setUsageError(null);
    try {
      const [usageData, orphanData] = await Promise.all([
        getStorageUsage(),
        listOrphanFiles().catch(() => null),
      ]);
      setUsage(usageData);
      setOrphanCounts(orphanData?.counts || null);
    } catch (err) {
      setUsageError(err?.message || 'Failed to load storage usage.');
    } finally {
      setUsageLoading(false);
    }
  }, [admin]);

  useEffect(() => {
    fetchAdminTelemetry();
  }, [fetchAdminTelemetry]);

  const handleReconcile = async () => {
    setReconciling(true);
    try {
      const reconciled = await reconcileStorageUsage();
      setUsage(reconciled);
      addToast({ type: 'success', message: 'Storage quota reconciled cleanly.' });
    } catch (err) {
      addToast({ type: 'error', message: err?.message || 'Reconcile failed.' });
    } finally {
      setReconciling(false);
    }
  };

  const handleCleanupOrphans = async () => {
    if (!window.confirm('Clean up expired upload tickets, expired trash items, and failed deletions?')) return;
    setCleaningOrphans(true);
    try {
      const result = await cleanupOrphanFiles({ dryRun: false, includeSoftDeletedExpired: true, maxDelete: 50 });
      addToast({
        type: 'success',
        message: `Cleaned ${result.cleaned} orphan/stale record(s)${result.failed ? `, ${result.failed} failed` : ''}.`,
      });
      fetchAdminTelemetry();
    } catch (err) {
      addToast({ type: 'error', message: err?.message || 'Orphan cleanup failed.' });
    } finally {
      setCleaningOrphans(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Page header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-100">
              <HardDrive className="h-5 w-5 text-primary-600" />
            </div>
            <div>
              <PageTitle>Files & Storage</PageTitle>
              <p className="text-sm text-slate-500">
                Upload, organize, preview, and manage files securely across your institute.
              </p>
            </div>
          </div>

          {admin && (
            <button
              type="button"
              onClick={fetchAdminTelemetry}
              disabled={usageLoading}
              className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${usageLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          )}
        </div>

        {/* Storage usage banner (admin only) */}
        {admin && (
          <StorageUsageBanner
            usage={usage}
            loading={usageLoading || reconciling}
            error={usageError}
            onReconcile={handleReconcile}
            showBreakdown
          />
        )}

        {/* Orphan / failed deletion alert (admin only) */}
        {admin && orphanCounts?.total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0" />
              <span>
                {orphanCounts.total} orphaned or failed-deletion asset(s) detected
                ({orphanCounts.deleteFailed} failed delete, {orphanCounts.expiredTickets} expired ticket, {orphanCounts.expiredSoftDeletes} expired trash).
              </span>
            </div>
            <button
              type="button"
              onClick={handleCleanupOrphans}
              disabled={cleaningOrphans}
              className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-50"
            >
              {cleaningOrphans ? 'Cleaning…' : 'Run Orphan Cleanup'}
            </button>
          </div>
        )}

        {/* File manager */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <FileManager onFilesChanged={fetchAdminTelemetry} />
        </div>
      </div>
    </DashboardLayout>
  );
};

export default FilesPage;
