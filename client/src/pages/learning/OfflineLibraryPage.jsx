// client/src/pages/learning/OfflineLibraryPage.jsx
// /dashboard/learn/offline — Offline Library & Offline Storage Manager (Module 23).

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Eye,
  HardDrive,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { DashboardLayout } from '../../layouts';
import { Button, Card, PageTitle } from '../../components/ui';
import { EmptyState, Skeleton } from '../../components/data-display';
import { Alert, ConfirmationDialog } from '../../components/feedback';
import { MaterialViewer } from '../../components/learning/MaterialViewer';
import { useOfflineMaterials } from '../../hooks/useOfflineMaterials';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import { formatFileSize } from '../../utils/filePresentation';
import { getStudyMaterialById } from '../../services/studyMaterialService';

export const OfflineLibraryPage = () => {
  const isOnline = useNetworkStatus();
  const {
    offlineItems,
    offlineLoading,
    storageEstimate,
    syncStatus,
    lastSyncedAt,
    saveMaterialOffline,
    removeSavedMaterial,
    clearAllSaved,
    openOfflinePreview,
    revalidateWithServer,
  } = useOfflineMaterials();

  const [previewState, setPreviewState] = useState(null); // { record, url, revoke }
  const [previewError, setPreviewError] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => () => {
    previewState?.revoke?.();
  }, [previewState]);

  const handleOpenPreview = async (record) => {
    setPreviewError('');
    previewState?.revoke?.();
    const res = await openOfflinePreview(record.materialId);
    if (!res) {
      setPreviewError(
        `Cached file for "${record.title}" was not found in browser Cache Storage (it may have been evicted by your browser). Reconnect and retry download.`
      );
      setPreviewState(null);
      return;
    }
    setPreviewState({ record, url: res.url, revoke: res.revoke });
  };

  const handleRetryFailed = async (record) => {
    try {
      const fresh = await getStudyMaterialById(record.materialId);
      await saveMaterialOffline(fresh);
    } catch {
      await removeSavedMaterial(record.materialId);
    }
  };

  const savedItems = offlineItems.filter((i) => i.status === 'saved');
  const failedItems = offlineItems.filter((i) => i.status === 'failed');
  const totalSavedBytes = savedItems.reduce((sum, item) => sum + (Number(item.sizeBytes) || 0), 0);

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <HardDrive className="h-5 w-5" />
            </div>
            <div>
              <PageTitle>Offline Library &amp; Storage</PageTitle>
              <p className="text-sm text-slate-500">
                Access downloaded study materials anytime, even without an internet connection.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link to="/dashboard/learn/subjects">
              <Button type="button" variant="secondary">Browse Library</Button>
            </Link>
            {isOnline && (
              <Button
                type="button"
                variant="secondary"
                disabled={syncStatus === 'syncing'}
                onClick={revalidateWithServer}
              >
                <RefreshCw className={`h-4 w-4 mr-1.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                {syncStatus === 'syncing' ? 'Syncing…' : 'Sync & Revalidate'}
              </Button>
            )}
            {offlineItems.length > 0 && (
              <Button type="button" variant="secondary" onClick={() => setConfirmClear(true)}>
                <Trash2 className="h-4 w-4 mr-1.5 text-rose-600" />
                Clear Saved
              </Button>
            )}
          </div>
        </div>

        {/* Storage Usage Summary + Security Policy Notice */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <Card.Body className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900">Offline Storage Summary</h2>
                <span className="text-xs font-medium text-slate-600">
                  {savedItems.length} saved · {formatFileSize(totalSavedBytes)} stored
                </span>
              </div>
              <p className="text-xs text-slate-600">
                {storageEstimate.supported && storageEstimate.quota
                  ? `Approximate browser origin storage: ${formatFileSize(storageEstimate.usage || 0)} used of ${formatFileSize(storageEstimate.quota)} available (browser estimate; actual device limits vary).`
                  : 'Browser storage estimate unavailable on this device; saved materials remain stored per account.'}
              </p>
              {lastSyncedAt && (
                <p className="text-[11px] text-slate-500">
                  Last access revalidation: {new Date(lastSyncedAt).toLocaleString('en-IN')}
                </p>
              )}
            </Card.Body>
          </Card>

          <Card className="border-amber-200 bg-amber-50/40">
            <Card.Body className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                <ShieldAlert className="h-4 w-4" />
                Offline Access Security Notice
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                While disconnected, your browser cannot check if a material was archived or revoked on the server. When you reconnect, DIKSHA automatically revalidates permissions and removes revoked copies. Signing out clears your offline cache.
              </p>
            </Card.Body>
          </Card>
        </div>

        {previewError && (
          <Alert variant="warning" title="Offline Resource Unavailable" onClose={() => setPreviewError('')}>
            {previewError}
          </Alert>
        )}

        {/* Inline Offline Previewer */}
        {previewState && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Offline Preview: {previewState.record.title}
              </h2>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  previewState.revoke?.();
                  setPreviewState(null);
                }}
              >
                Close Preview
              </Button>
            </div>
            <MaterialViewer
              material={{
                _id: previewState.record.materialId,
                title: previewState.record.title,
                materialType: 'file',
                file: {
                  originalName: previewState.record.originalName,
                  mimeType: previewState.record.mimeType,
                  sizeBytes: previewState.record.sizeBytes,
                },
              }}
              offlineBlobUrl={previewState.url}
              isOfflineMode
            />
          </div>
        )}

        {/* Failed Downloads Section */}
        {failedItems.length > 0 && (
          <Card className="border-rose-200 bg-rose-50/40">
            <Card.Body className="space-y-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-rose-800">
                <AlertTriangle className="h-4 w-4" />
                Failed Offline Downloads ({failedItems.length})
              </h2>
              <div className="space-y-2">
                {failedItems.map((item) => (
                  <div
                    key={item.key}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">{item.title}</p>
                      <p className="text-rose-600">{item.errorMessage || 'Download interrupted.'}</p>
                    </div>
                    <div className="flex gap-2">
                      {isOnline && (
                        <Button type="button" size="sm" variant="primary" onClick={() => handleRetryFailed(item)}>
                          Retry
                        </Button>
                      )}
                      <Button type="button" size="sm" variant="secondary" onClick={() => removeSavedMaterial(item.materialId)}>
                        Remove
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </Card.Body>
          </Card>
        )}

        {/* Saved Materials List */}
        {offlineLoading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2" aria-busy="true">
            <Skeleton className="h-32 w-full rounded-xl" />
            <Skeleton className="h-32 w-full rounded-xl" />
          </div>
        ) : savedItems.length === 0 ? (
          <EmptyState
            headingLevel={2}
            title="No offline materials saved yet"
            description="Open any PDF or image study material while online and click Save Offline to read it without internet."
            action={
              <Link to="/dashboard/learn/subjects">
                <Button type="button" variant="primary">Explore Study Materials</Button>
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {savedItems.map((item) => (
              <Card key={item.key}>
                <Card.Body className="flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                        {item.category}
                      </span>
                      <span className="text-xs text-slate-500">{formatFileSize(item.sizeBytes)}</span>
                    </div>
                    <h3 className="mt-2 text-base font-semibold text-slate-900">{item.title}</h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {item.subjectName ? `${item.subjectName} · ` : ''}
                      Saved {new Date(item.savedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                    </p>
                    {item.needsRefresh && (
                      <p className="mt-1 text-xs font-medium text-amber-700">
                        Updated on server — re-download when convenient.
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                    <Button type="button" size="sm" variant="primary" onClick={() => handleOpenPreview(item)}>
                      <Eye className="h-3.5 w-3.5 mr-1" />
                      Open Offline
                    </Button>
                    <div className="flex gap-1.5">
                      {item.needsRefresh && isOnline && (
                        <Button type="button" size="sm" variant="secondary" onClick={() => handleRetryFailed(item)}>
                          <RefreshCw className="h-3.5 w-3.5 mr-1" />
                          Update
                        </Button>
                      )}
                      <Button type="button" size="sm" variant="secondary" onClick={() => removeSavedMaterial(item.materialId)}>
                        <Trash2 className="h-3.5 w-3.5 mr-1 text-rose-600" />
                        Remove
                      </Button>
                    </div>
                  </div>
                </Card.Body>
              </Card>
            ))}
          </div>
        )}
      </div>

      <ConfirmationDialog
        isOpen={confirmClear}
        onClose={() => setConfirmClear(false)}
        onConfirm={async () => {
          await clearAllSaved();
          previewState?.revoke?.();
          setPreviewState(null);
          setConfirmClear(false);
        }}
        title="Clear all saved offline materials?"
        message="This removes all cached offline study materials for your account on this device."
        confirmText="Clear All"
        isDangerous
      />
    </DashboardLayout>
  );
};

export default OfflineLibraryPage;
