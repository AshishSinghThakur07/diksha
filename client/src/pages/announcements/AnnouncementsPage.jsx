// client/src/pages/announcements/AnnouncementsPage.jsx
// /dashboard/announcements — Role-aware Announcements Management Workspace (Module 19).

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BellRing, CheckCheck, Megaphone, Plus } from 'lucide-react';
import { DashboardLayout } from '../../layouts';
import { useAuth } from '../../context/AuthContext';
import { Button, Card, PageTitle } from '../../components/ui';
import { Alert, Modal, useToast } from '../../components/feedback';
import Tabs, { tabId, tabPanelId } from '../../components/ui/Tabs';
import {
  AnnouncementAnalyticsPanel,
  AnnouncementDetailsModal,
  AnnouncementEmptyState,
  AnnouncementErrorState,
  AnnouncementFeed,
  AnnouncementFilters,
  AnnouncementForm,
  AnnouncementLoadingSkeleton,
} from '../../components/announcements';
import {
  acknowledgeAnnouncement,
  archiveAnnouncement,
  createAnnouncement,
  deleteAnnouncement,
  deleteAnnouncementAttachment,
  describeError,
  getAnnouncementMetadata,
  getAnnouncementUnreadCount,
  getMyAnnouncementFeed,
  listManagementAnnouncements,
  listScheduledAnnouncements,
  markAnnouncementRead,
  publishAnnouncement,
  updateAnnouncement,
  uploadAnnouncementAttachment,
} from '../../services/announcementService';

const DEFAULT_FILTERS = {
  search: '',
  category: '',
  priority: '',
  status: '',
  unreadOnly: false,
  page: 1,
  limit: 12,
};

export const AnnouncementsPage = () => {
  const { user } = useAuth();
  const { addToast } = useToast();
  const role = user?.role;
  const isStaff = ['owner', 'admin', 'teacher'].includes(role);
  const isTeacher = role === 'teacher';

  const [activeTab, setActiveTab] = useState('feed');
  const [meta, setMeta] = useState({ categories: [], branches: [], batches: [], academicSessions: [], recipients: [] });
  const [metaError, setMetaError] = useState('');

  // Tab filter state (isolated filters for feed vs staff views so switching tabs preserves state)
  const [feedFilters, setFeedFilters] = useState(DEFAULT_FILTERS);
  const [manageFilters, setManageFilters] = useState(DEFAULT_FILTERS);
  const [scheduledFilters, setScheduledFilters] = useState(DEFAULT_FILTERS);
  const [archivedFilters, setArchivedFilters] = useState(DEFAULT_FILTERS);

  // List datasets
  const [feedData, setFeedData] = useState({ announcements: [], pagination: { page: 1, pages: 1, total: 0 } });
  const [manageData, setManageData] = useState({ announcements: [], pagination: { page: 1, pages: 1, total: 0 } });
  const [scheduledData, setScheduledData] = useState({ announcements: [], pagination: { page: 1, pages: 1, total: 0 } });
  const [archivedData, setArchivedData] = useState({ announcements: [], pagination: { page: 1, pages: 1, total: 0 } });

  const [unreadStats, setUnreadStats] = useState({ unreadCount: 0, pendingAcknowledgementCount: 0 });
  const [tabLoading, setTabLoading] = useState(true);
  const [tabError, setTabError] = useState(null);

  // Composer / Edit state
  const [editingAnnouncement, setEditingAnnouncement] = useState(null);
  const [savingForm, setSavingForm] = useState(false);
  const [formError, setFormError] = useState(null);

  // Interactive modals & row actions
  const [detailModal, setDetailModal] = useState({ open: false, announcement: null });
  const [analyticsModal, setAnalyticsModal] = useState({ open: false, announcement: null });
  const [confirmModal, setConfirmModal] = useState({ open: false, mode: null, announcement: null });

  const [markingReadId, setMarkingReadId] = useState(null);
  const [acknowledgingId, setAcknowledgingId] = useState(null);
  const [actionPendingId, setActionPendingId] = useState(null);
  const [ackErrorsById, setAckErrorsById] = useState({});
  const [actionError, setActionError] = useState('');

  const tabs = useMemo(() => {
    const unreadLabel = unreadStats.unreadCount > 0 ? `My Feed (${unreadStats.unreadCount} unread)` : 'My Feed';
    if (!isStaff) {
      return [{ id: 'feed', label: unreadLabel }];
    }
    return [
      { id: 'feed', label: unreadLabel },
      { id: 'compose', label: editingAnnouncement ? 'Edit Announcement' : 'Create Announcement' },
      { id: 'manage', label: 'Manage All' },
      { id: 'scheduled', label: 'Scheduled' },
      { id: 'archived', label: 'Archived' },
    ];
  }, [isStaff, unreadStats.unreadCount, editingAnnouncement]);

  const loadMetadata = useCallback(async () => {
    setMetaError('');
    try {
      const m = await getAnnouncementMetadata();
      setMeta(m || {});
    } catch (err) {
      setMetaError(describeError(err).message);
    }
  }, []);

  const refreshUnreadStats = useCallback(async () => {
    try {
      const stats = await getAnnouncementUnreadCount();
      setUnreadStats({
        unreadCount: Number(stats?.unreadCount || 0),
        pendingAcknowledgementCount: Number(stats?.pendingAcknowledgementCount || 0),
      });
    } catch {
      // Non-fatal counter error; feed error banner surfaces primary connectivity failures.
    }
  }, []);

  const loadActiveList = useCallback(async (tabToLoad = activeTab) => {
    if (tabToLoad === 'compose') return;
    setTabLoading(true);
    setTabError(null);
    try {
      if (tabToLoad === 'feed') {
        const res = await getMyAnnouncementFeed(feedFilters);
        setFeedData(res);
      } else if (tabToLoad === 'manage') {
        const res = await listManagementAnnouncements(manageFilters);
        setManageData(res);
      } else if (tabToLoad === 'scheduled') {
        const res = await listScheduledAnnouncements(scheduledFilters);
        setScheduledData(res);
      } else if (tabToLoad === 'archived') {
        const res = await listManagementAnnouncements({
          ...archivedFilters,
          status: 'archived',
          includeArchived: true,
        });
        setArchivedData(res);
      }
    } catch (err) {
      setTabError(describeError(err));
    } finally {
      setTabLoading(false);
    }
  }, [activeTab, feedFilters, manageFilters, scheduledFilters, archivedFilters]);

  useEffect(() => {
    loadMetadata();
    refreshUnreadStats();
  }, [loadMetadata, refreshUnreadStats]);

  useEffect(() => {
    loadActiveList(activeTab);
  }, [loadActiveList, activeTab]);

  // Patch receipt status across feed & modal without refetching the entire list unless desired
  const applyLocalReceiptUpdate = (announcementId, receiptPatch) => {
    setFeedData((prev) => ({
      ...prev,
      announcements: prev.announcements.map((item) =>
        item.id === announcementId
          ? { ...item, receipt: { ...(item.receipt || {}), ...receiptPatch } }
          : item
      ),
    }));
    setDetailModal((prev) =>
      prev.open && prev.announcement?.id === announcementId
        ? {
            ...prev,
            announcement: {
              ...prev.announcement,
              receipt: { ...(prev.announcement.receipt || {}), ...receiptPatch },
            },
          }
        : prev
    );
  };

  const handleMarkRead = async (announcementId) => {
    setMarkingReadId(announcementId);
    setActionError('');
    try {
      const receipt = await markAnnouncementRead(announcementId);
      applyLocalReceiptUpdate(announcementId, {
        status: receipt.status,
        readAt: receipt.readAt,
        acknowledgedAt: receipt.acknowledgedAt,
      });
      refreshUnreadStats();
    } catch (err) {
      setActionError(describeError(err).message);
      throw err;
    } finally {
      setMarkingReadId(null);
    }
  };

  const handleAcknowledge = async (announcementId) => {
    setAcknowledgingId(announcementId);
    setAckErrorsById((prev) => ({ ...prev, [announcementId]: '' }));
    setActionError('');
    try {
      const receipt = await acknowledgeAnnouncement(announcementId);
      applyLocalReceiptUpdate(announcementId, {
        status: receipt.status,
        readAt: receipt.readAt,
        acknowledgedAt: receipt.acknowledgedAt,
      });
      refreshUnreadStats();
      addToast('Announcement acknowledged.', 'success');
    } catch (err) {
      const msg = describeError(err).message;
      setAckErrorsById((prev) => ({ ...prev, [announcementId]: msg }));
      setActionError(msg);
    } finally {
      setAcknowledgingId(null);
    }
  };

  const handleComposerSubmit = async ({ payload, action, queuedFiles }) => {
    setSavingForm(true);
    setFormError(null);
    try {
      let savedAnnouncement;

      if (editingAnnouncement) {
        savedAnnouncement = await updateAnnouncement(editingAnnouncement.id, payload);
      } else {
        // Upload attachments while still draft if queued files exist, so subscribers never receive partial notices
        const deferPublishUntilUploads = queuedFiles.length > 0 && (action === 'publish' || action === 'schedule');
        const initialPayload = deferPublishUntilUploads ? { ...payload, action: 'draft' } : payload;
        savedAnnouncement = await createAnnouncement(initialPayload);
      }

      if (queuedFiles.length > 0) {
        const failedUploads = [];
        for (const file of queuedFiles) {
          try {
            const attached = await uploadAnnouncementAttachment(savedAnnouncement.id, file);
            savedAnnouncement = {
              ...savedAnnouncement,
              attachments: [...(savedAnnouncement.attachments || []), attached],
            };
          } catch (uploadErr) {
            failedUploads.push(`${file.name}: ${describeError(uploadErr).message}`);
          }
        }

        if (failedUploads.length > 0) {
          // Keep user on edit form for this saved draft so they can retry failed uploads without duplicating notices
          setEditingAnnouncement(savedAnnouncement);
          setFormError({
            message: `Announcement saved, but ${failedUploads.length} attachment(s) failed: ${failedUploads.join(' | ')}`,
            fieldErrors: {},
          });
          setSavingForm(false);
          return;
        }

        if (!editingAnnouncement && (action === 'publish' || action === 'schedule')) {
          savedAnnouncement = await publishAnnouncement(
            savedAnnouncement.id,
            action === 'schedule' ? { scheduledAt: payload.scheduledAt } : {}
          );
        }
      }

      const toastMsg = editingAnnouncement
        ? 'Announcement updated successfully.'
        : action === 'publish'
          ? 'Announcement published to target audience.'
          : action === 'schedule'
            ? 'Announcement scheduled for automated publishing.'
            : 'Announcement saved as draft.';

      addToast(toastMsg, 'success');
      setEditingAnnouncement(null);
      setActiveTab(action === 'schedule' ? 'scheduled' : 'manage');
      refreshUnreadStats();
      loadActiveList(action === 'schedule' ? 'scheduled' : 'manage');
    } catch (err) {
      const parsed = describeError(err);
      setFormError(parsed);
      addToast(parsed.message, 'error');
    } finally {
      setSavingForm(false);
    }
  };

  const handleDeleteExistingAttachment = async (attachmentId) => {
    if (!editingAnnouncement) return;
    setFormError(null);
    try {
      await deleteAnnouncementAttachment(editingAnnouncement.id, attachmentId);
      setEditingAnnouncement((prev) =>
        prev
          ? {
              ...prev,
              attachments: (prev.attachments || []).filter((a) => a.attachmentId !== attachmentId),
            }
          : prev
      );
      addToast('Attachment removed.', 'success');
    } catch (err) {
      const parsed = describeError(err);
      setFormError(parsed);
    }
  };

  const handleQuickPublish = async (ann) => {
    setActionPendingId(ann.id);
    setActionError('');
    try {
      await publishAnnouncement(ann.id, {});
      addToast(`"${ann.title}" is now published.`, 'success');
      refreshUnreadStats();
      await loadActiveList(activeTab);
    } catch (err) {
      const parsed = describeError(err);
      setActionError(parsed.message);
    } finally {
      setActionPendingId(null);
    }
  };

  const handleTogglePin = async (ann) => {
    setActionPendingId(ann.id);
    setActionError('');
    try {
      await updateAnnouncement(ann.id, {
        isPinned: !ann.isPinned,
        expectedUpdatedAt: ann.updatedAt,
      });
      addToast(ann.isPinned ? 'Announcement unpinned.' : 'Announcement pinned to top.', 'success');
      await loadActiveList(activeTab);
    } catch (err) {
      const parsed = describeError(err);
      setActionError(parsed.message);
    } finally {
      setActionPendingId(null);
    }
  };

  const executeConfirmedLifecycleAction = async () => {
    const { mode, announcement } = confirmModal;
    if (!announcement) return;
    setActionPendingId(announcement.id);
    setActionError('');
    try {
      if (mode === 'archive') {
        await archiveAnnouncement(announcement.id, {});
        addToast(`"${announcement.title}" moved to archive.`, 'success');
      } else if (mode === 'delete') {
        await deleteAnnouncement(announcement.id);
        addToast(`Draft "${announcement.title}" deleted.`, 'success');
      }
      setConfirmModal({ open: false, mode: null, announcement: null });
      refreshUnreadStats();
      await loadActiveList(activeTab);
    } catch (err) {
      const parsed = describeError(err);
      setActionError(parsed.message);
      setConfirmModal({ open: false, mode: null, announcement: null });
    } finally {
      setActionPendingId(null);
    }
  };

  const currentFilters =
    activeTab === 'feed'
      ? feedFilters
      : activeTab === 'manage'
        ? manageFilters
        : activeTab === 'scheduled'
          ? scheduledFilters
          : archivedFilters;

  const setCurrentFilters =
    activeTab === 'feed'
      ? setFeedFilters
      : activeTab === 'manage'
        ? setManageFilters
        : activeTab === 'scheduled'
          ? setScheduledFilters
          : setArchivedFilters;

  const hasActiveFilters = Boolean(
    currentFilters.search || currentFilters.category || currentFilters.priority || currentFilters.status || currentFilters.unreadOnly
  );

  const renderListPanel = ({ dataset, listMode, emptyVariant, showUnreadToggle = false, showStatusFilter = false }) => {
    if (tabError) {
      return (
        <AnnouncementErrorState
          title="Could not fetch announcements"
          error={tabError}
          onRetry={() => loadActiveList(activeTab)}
          retrying={tabLoading}
        />
      );
    }

    return (
      <div className="space-y-4">
        <AnnouncementFilters
          filters={currentFilters}
          onChange={setCurrentFilters}
          onRefresh={() => loadActiveList(activeTab)}
          categories={meta.categories || []}
          loading={tabLoading}
          showUnreadToggle={showUnreadToggle}
          showStatusFilter={showStatusFilter}
        />

        {tabLoading && !dataset.announcements.length ? (
          <AnnouncementLoadingSkeleton count={3} />
        ) : (
          <AnnouncementFeed
            announcements={dataset.announcements}
            pagination={dataset.pagination}
            mode={listMode}
            onPageChange={(page) => setCurrentFilters((prev) => ({ ...prev, page }))}
            onOpenDetails={(ann) => setDetailModal({ open: true, announcement: ann })}
            onMarkRead={listMode === 'feed' ? handleMarkRead : undefined}
            onAcknowledge={listMode === 'feed' ? handleAcknowledge : undefined}
            onEdit={
              isStaff && listMode === 'manage'
                ? (ann) => {
                    setEditingAnnouncement(ann);
                    setFormError(null);
                    setActiveTab('compose');
                  }
                : undefined
            }
            onPublish={isStaff && listMode === 'manage' ? handleQuickPublish : undefined}
            onTogglePin={isStaff && listMode === 'manage' ? handleTogglePin : undefined}
            onArchive={
              isStaff && listMode === 'manage'
                ? (ann) => setConfirmModal({ open: true, mode: 'archive', announcement: ann })
                : undefined
            }
            onDelete={
              isStaff && listMode === 'manage'
                ? (ann) => setConfirmModal({ open: true, mode: 'delete', announcement: ann })
                : undefined
            }
            onViewReceipts={
              isStaff
                ? (ann) => setAnalyticsModal({ open: true, announcement: ann })
                : undefined
            }
            markingReadId={markingReadId}
            acknowledgingId={acknowledgingId}
            actionPendingId={actionPendingId}
            ackErrorsById={ackErrorsById}
            actionError={actionError}
            onDismissActionError={() => setActionError('')}
            emptyState={
              <AnnouncementEmptyState
                variant={emptyVariant}
                hasActiveFilters={hasActiveFilters}
                onClearFilters={() => setCurrentFilters(DEFAULT_FILTERS)}
                onCreateNew={
                  isStaff && emptyVariant !== 'archived'
                    ? () => {
                        setEditingAnnouncement(null);
                        setFormError(null);
                        setActiveTab('compose');
                      }
                    : undefined
                }
              />
            }
          />
        )}
      </div>
    );
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <PageTitle
            title="Announcements & Notices"
            subtitle="Centralized institute communication, priority broadcasts, attachments, and read/acknowledgement tracking"
          />

          {isStaff && activeTab !== 'compose' && (
            <Button
              type="button"
              onClick={() => {
                setEditingAnnouncement(null);
                setFormError(null);
                setActiveTab('compose');
              }}
            >
              <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
              New Announcement
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Card>
            <Card.Body className="flex items-center gap-3 p-4">
              <div className="rounded-lg bg-primary-50 p-2.5 text-primary-700">
                <BellRing className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Unread Notices</p>
                <p className="text-xl font-bold text-slate-900">{unreadStats.unreadCount}</p>
              </div>
            </Card.Body>
          </Card>

          <Card>
            <Card.Body className="flex items-center gap-3 p-4">
              <div className="rounded-lg bg-amber-50 p-2.5 text-amber-700">
                <CheckCheck className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Pending Acknowledgements</p>
                <p className="text-xl font-bold text-slate-900">{unreadStats.pendingAcknowledgementCount}</p>
              </div>
            </Card.Body>
          </Card>

          <Card>
            <Card.Body className="flex items-center gap-3 p-4">
              <div className="rounded-lg bg-slate-100 p-2.5 text-slate-700">
                <Megaphone className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Your Access Scope</p>
                <p className="text-sm font-semibold text-slate-900 capitalize">
                  {isTeacher ? 'Teacher (Assigned Batches)' : isStaff ? 'Administrator Broadcast' : 'Recipient Feed'}
                </p>
              </div>
            </Card.Body>
          </Card>
        </div>

        {metaError && (
          <Alert variant="warning" title="Metadata sync warning" onClose={() => setMetaError('')}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{metaError}</span>
              <Button type="button" size="sm" variant="secondary" onClick={loadMetadata}>
                Retry Sync
              </Button>
            </div>
          </Alert>
        )}

        <Tabs
          tabs={tabs}
          value={activeTab}
          onChange={(nextTab) => {
            setActionError('');
            setActiveTab(nextTab);
          }}
          idPrefix="announcements"
          label="Announcements Workspace Tabs"
        />

        <div
          role="tabpanel"
          id={tabPanelId('announcements', activeTab)}
          aria-labelledby={tabId('announcements', activeTab)}
          tabIndex={0}
          className="focus:outline-none"
        >
          {activeTab === 'feed' &&
            renderListPanel({
              dataset: feedData,
              listMode: 'feed',
              emptyVariant: 'feed',
              showUnreadToggle: true,
            })}

          {activeTab === 'compose' && isStaff && (
            <AnnouncementForm
              editing={editingAnnouncement}
              meta={meta}
              isTeacher={isTeacher}
              onSubmit={handleComposerSubmit}
              onDeleteAttachment={editingAnnouncement ? handleDeleteExistingAttachment : undefined}
              onCancel={() => {
                setEditingAnnouncement(null);
                setFormError(null);
                setActiveTab('manage');
              }}
              saving={savingForm}
              errorState={formError}
            />
          )}

          {activeTab === 'manage' &&
            isStaff &&
            renderListPanel({
              dataset: manageData,
              listMode: 'manage',
              emptyVariant: 'manage',
              showStatusFilter: true,
            })}

          {activeTab === 'scheduled' &&
            isStaff &&
            renderListPanel({
              dataset: scheduledData,
              listMode: 'manage',
              emptyVariant: 'scheduled',
            })}

          {activeTab === 'archived' &&
            isStaff &&
            renderListPanel({
              dataset: archivedData,
              listMode: 'manage',
              emptyVariant: 'archived',
            })}
        </div>

        <AnnouncementDetailsModal
          announcementId={detailModal.announcement?.id}
          initialAnnouncement={detailModal.announcement}
          isOpen={detailModal.open}
          onClose={() => setDetailModal({ open: false, announcement: null })}
          onMarkRead={activeTab === 'feed' ? handleMarkRead : undefined}
          onAcknowledge={handleAcknowledge}
          acknowledging={acknowledgingId === detailModal.announcement?.id}
          ackError={detailModal.announcement?.id ? ackErrorsById[detailModal.announcement.id] || '' : ''}
          showAuditHistory={isStaff}
        />

        <Modal
          isOpen={analyticsModal.open}
          onClose={() => setAnalyticsModal({ open: false, announcement: null })}
          title="Read Receipts & Acknowledgement Analytics"
          size="xl"
        >
          {analyticsModal.announcement && (
            <AnnouncementAnalyticsPanel
              announcementId={analyticsModal.announcement.id}
              announcementTitle={analyticsModal.announcement.title}
            />
          )}
        </Modal>

        <Modal
          isOpen={confirmModal.open}
          onClose={() => !actionPendingId && setConfirmModal({ open: false, mode: null, announcement: null })}
          title={confirmModal.mode === 'delete' ? 'Delete Draft Announcement' : 'Archive Announcement'}
          size="sm"
          footer={
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={Boolean(actionPendingId)}
                onClick={() => setConfirmModal({ open: false, mode: null, announcement: null })}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                variant="primary"
                className={confirmModal.mode === 'delete' ? 'bg-rose-600 hover:bg-rose-700' : ''}
                disabled={Boolean(actionPendingId)}
                onClick={executeConfirmedLifecycleAction}
              >
                {actionPendingId
                  ? 'Processing...'
                  : confirmModal.mode === 'delete'
                    ? 'Delete Draft'
                    : 'Archive Notice'}
              </Button>
            </div>
          }
        >
          <p className="text-sm text-slate-700">
            {confirmModal.mode === 'delete'
              ? `Permanently delete draft "${confirmModal.announcement?.title}" and its attachments? This cannot be undone.`
              : `Archive "${confirmModal.announcement?.title}"? It will be removed from recipient feeds while preserving read receipts and audit history.`}
          </p>
        </Modal>
      </div>
    </DashboardLayout>
  );
};

export default AnnouncementsPage;
