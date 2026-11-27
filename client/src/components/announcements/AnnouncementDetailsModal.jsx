// client/src/components/announcements/AnnouncementDetailsModal.jsx
import React, { useEffect, useState } from 'react';
import { Calendar, Download, FileText, History, RefreshCw, Users, X } from 'lucide-react';
import { Button } from '../ui';
import { Alert } from '../feedback';
import {
  AnnouncementCategoryBadge,
  AnnouncementPriorityBadge,
  AnnouncementStatusBadge,
  PinnedBadge,
} from './AnnouncementBadges';
import ReadReceiptIndicator from './ReadReceiptIndicator';
import AcknowledgementButton from './AcknowledgementButton';
import {
  describeAudience,
  formatDateTimeShort,
  formatFileSize,
} from '../../utils/announcementPresentation';
import {
  describeError,
  downloadAnnouncementAttachment,
  getAnnouncementDetails,
} from '../../services/announcementService';

export const AnnouncementDetailsModal = ({
  announcementId,
  initialAnnouncement = null,
  isOpen = false,
  onClose,
  onMarkRead,
  onAcknowledge,
  acknowledging = false,
  ackError = '',
  showAuditHistory = false,
}) => {
  const [announcement, setAnnouncement] = useState(initialAnnouncement);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [downloadingId, setDownloadingId] = useState(null);
  const [downloadError, setDownloadError] = useState('');
  const [readSyncError, setReadSyncError] = useState('');

  const fetchDetails = async () => {
    if (!announcementId) return;
    setLoading(true);
    setLoadError('');
    try {
      const data = await getAnnouncementDetails(announcementId);
      setAnnouncement(data.announcement);
      setEvents(data.events || []);

      if (
        onMarkRead &&
        data.announcement?.status === 'published' &&
        (!data.announcement.receipt || data.announcement.receipt.status === 'unread')
      ) {
        try {
          await onMarkRead(announcementId);
          setAnnouncement((prev) =>
            prev
              ? {
                  ...prev,
                  receipt: {
                    ...(prev.receipt || {}),
                    status: prev.receipt?.status === 'acknowledged' ? 'acknowledged' : 'viewed',
                    readAt: prev.receipt?.readAt || new Date().toISOString(),
                  },
                }
              : prev
          );
        } catch (readErr) {
          setReadSyncError(describeError(readErr).message);
        }
      }
    } catch (err) {
      setLoadError(describeError(err).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return undefined;
    setAnnouncement(initialAnnouncement);
    setEvents([]);
    setDownloadError('');
    setReadSyncError('');
    fetchDetails();

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, announcementId]);

  useEffect(() => {
    if (initialAnnouncement && announcement && initialAnnouncement.id === announcement.id) {
      setAnnouncement((prev) => ({
        ...prev,
        ...initialAnnouncement,
      }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialAnnouncement]);

  if (!isOpen) return null;

  const handleDownload = async (att) => {
    if (!announcement) return;
    setDownloadingId(att.attachmentId);
    setDownloadError('');
    try {
      await downloadAnnouncementAttachment(announcement.id, att.attachmentId, att.originalName);
    } catch (err) {
      setDownloadError(`Failed to download "${att.originalName}": ${describeError(err).message}`);
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="announcement-detail-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              {announcement?.isPinned && <PinnedBadge />}
              {announcement && <AnnouncementPriorityBadge priority={announcement.priority} />}
              {announcement && <AnnouncementCategoryBadge category={announcement.category} />}
              {announcement && <AnnouncementStatusBadge status={announcement.status} />}
            </div>
            <h2 id="announcement-detail-title" className="text-lg font-semibold text-slate-900">
              {announcement?.title || 'Announcement Details'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-500"
            aria-label="Close announcement details"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {loading && !announcement && (
            <div className="space-y-3 animate-pulse">
              <div className="h-4 w-2/3 rounded bg-slate-200" />
              <div className="h-24 w-full rounded bg-slate-100" />
              <div className="h-4 w-1/2 rounded bg-slate-200" />
            </div>
          )}

          {loadError && (
            <Alert variant="error" title="Could not load full announcement details">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>{loadError}</span>
                <Button type="button" size="sm" variant="secondary" onClick={fetchDetails}>
                  <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                  Retry
                </Button>
              </div>
            </Alert>
          )}

          {readSyncError && (
            <Alert variant="warning" title="Read receipt notice" onClose={() => setReadSyncError('')}>
              Notice loaded, but read receipt sync returned: {readSyncError}
            </Alert>
          )}

          {announcement && (
            <>
              <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 sm:grid-cols-2">
                <div className="flex items-start gap-2">
                  <Users className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  <div>
                    <span className="font-semibold text-slate-800">Audience: </span>
                    {describeAudience(announcement)}
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  <div className="space-y-0.5">
                    <div>
                      <span className="font-semibold text-slate-800">Posted: </span>
                      {formatDateTimeShort(announcement.publishedAt || announcement.createdAt)}
                    </div>
                    {announcement.scheduledAt && (
                      <div>
                        <span className="font-semibold text-slate-800">Scheduled: </span>
                        {formatDateTimeShort(announcement.scheduledAt)}
                      </div>
                    )}
                    {announcement.expiresAt && (
                      <div>
                        <span className="font-semibold text-slate-800">Expires: </span>
                        {formatDateTimeShort(announcement.expiresAt)}
                      </div>
                    )}
                  </div>
                </div>
                {announcement.createdByUser && (
                  <div className="sm:col-span-2 text-slate-600">
                    <span className="font-semibold text-slate-800">Published by: </span>
                    {announcement.createdByUser.fullName}
                  </div>
                )}
              </div>

              {announcement.description && (
                <p className="rounded-md border-l-4 border-primary-300 bg-primary-50/30 px-3.5 py-2 text-sm font-medium text-slate-800">
                  {announcement.description}
                </p>
              )}

              <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                {announcement.content}
              </div>

              {announcement.attachments?.length > 0 && (
                <div className="space-y-2 rounded-lg border border-slate-200 p-4">
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                    <FileText className="h-4 w-4 text-slate-500" aria-hidden="true" />
                    Attachments ({announcement.attachments.length})
                  </h3>

                  {downloadError && (
                    <Alert variant="error" title="Attachment download failed" onClose={() => setDownloadError('')}>
                      {downloadError}
                    </Alert>
                  )}

                  <ul className="space-y-2">
                    {announcement.attachments.map((att) => (
                      <li
                        key={att.attachmentId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-900">{att.originalName}</p>
                          <p className="text-slate-500">
                            {formatFileSize(att.sizeBytes)} · {att.mimeType}
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={downloadingId === att.attachmentId}
                          onClick={() => handleDownload(att)}
                        >
                          <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                          {downloadingId === att.attachmentId ? 'Downloading...' : 'Download'}
                        </Button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {showAuditHistory && events.length > 0 && (
                <div className="space-y-2 rounded-lg border border-slate-200 p-4">
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                    <History className="h-4 w-4 text-slate-500" aria-hidden="true" />
                    Lifecycle Audit Trail
                  </h3>
                  <ul className="space-y-1.5 text-xs text-slate-600">
                    {events.map((ev) => (
                      <li key={ev._id || `${ev.type}-${ev.createdAt}`} className="flex flex-wrap justify-between gap-2 border-b border-slate-100 pb-1 last:border-b-0">
                        <span>
                          <strong className="text-slate-800">{ev.type}</strong>
                          {ev.previousStatus || ev.nextStatus
                            ? ` (${ev.previousStatus || 'none'} -> ${ev.nextStatus || 'none'})`
                            : ''}
                          {ev.note ? ` · ${ev.note}` : ''}
                        </span>
                        <span className="text-slate-500">{formatDateTimeShort(ev.createdAt)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          {announcement && (
            <ReadReceiptIndicator
              receipt={announcement.receipt}
              requiresAcknowledgement={announcement.requiresAcknowledgement}
            />
          )}

          <div className="flex flex-wrap items-center gap-2">
            {announcement && onAcknowledge && (
              <AcknowledgementButton
                announcement={announcement}
                onAcknowledge={onAcknowledge}
                loading={acknowledging}
                errorMessage={ackError}
              />
            )}
            <Button type="button" size="sm" variant="secondary" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AnnouncementDetailsModal;
