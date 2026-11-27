// client/src/components/announcements/AnnouncementCard.jsx
import React from 'react';
import { Archive, BarChart3, CalendarClock, Edit3, Eye, Paperclip, Pin, PinOff, Send, Trash2, Users } from 'lucide-react';
import { Button, Card } from '../ui';
import {
  AnnouncementCategoryBadge,
  AnnouncementPriorityBadge,
  AnnouncementStatusBadge,
  PinnedBadge,
} from './AnnouncementBadges';
import ReadReceiptIndicator from './ReadReceiptIndicator';
import AcknowledgementButton from './AcknowledgementButton';
import { describeAudience, formatDateTimeShort } from '../../utils/announcementPresentation';

export const AnnouncementCard = ({
  announcement,
  mode = 'feed',
  onOpen,
  onMarkRead,
  onAcknowledge,
  onEdit,
  onPublish,
  onTogglePin,
  onArchive,
  onDelete,
  onViewReceipts,
  markingRead = false,
  acknowledging = false,
  actionPending = false,
  ackError = '',
}) => {
  const isUnread = mode === 'feed' && (!announcement.receipt || announcement.receipt.status === 'unread');
  const displayTimestamp =
    announcement.publishedAt || announcement.scheduledAt || announcement.updatedAt || announcement.createdAt;
  const attachmentCount = announcement.attachments?.length || 0;

  return (
    <Card
      className={`transition-shadow hover:shadow-md ${
        isUnread ? 'border-l-4 border-l-primary-600 bg-primary-50/15' : ''
      }`}
    >
      <Card.Body className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {announcement.isPinned && <PinnedBadge />}
            <AnnouncementPriorityBadge priority={announcement.priority} />
            <AnnouncementCategoryBadge category={announcement.category} />
            {(mode === 'manage' || announcement.status !== 'published') && (
              <AnnouncementStatusBadge status={announcement.status} />
            )}
          </div>

          {mode === 'feed' && (
            <ReadReceiptIndicator
              receipt={announcement.receipt}
              requiresAcknowledgement={announcement.requiresAcknowledgement}
              compact
            />
          )}
        </div>

        <div className="space-y-1">
          <button
            type="button"
            onClick={() => onOpen?.(announcement)}
            className="text-left text-base font-semibold text-slate-900 hover:text-primary-700 focus:outline-none focus:underline"
          >
            {announcement.title}
          </button>
          <p className="text-sm text-slate-600 line-clamp-2">{announcement.description || announcement.content}</p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1">
            <Users className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            {describeAudience(announcement)}
          </span>

          <span className="inline-flex items-center gap-1">
            <CalendarClock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            {announcement.status === 'scheduled' && announcement.scheduledAt
              ? `Scheduled: ${formatDateTimeShort(announcement.scheduledAt)}`
              : `Posted: ${formatDateTimeShort(displayTimestamp)}`}
          </span>

          {announcement.expiresAt && (
            <span>Expires: {formatDateTimeShort(announcement.expiresAt)}</span>
          )}

          {attachmentCount > 0 && (
            <span className="inline-flex items-center gap-1 font-medium text-slate-700">
              <Paperclip className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              {attachmentCount} {attachmentCount === 1 ? 'attachment' : 'attachments'}
            </span>
          )}

          {announcement.createdByUser?.fullName && (
            <span>By {announcement.createdByUser.fullName}</span>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="secondary" onClick={() => onOpen?.(announcement)}>
              <Eye className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              View Details
            </Button>

            {mode === 'feed' && isUnread && onMarkRead && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={markingRead}
                onClick={() => onMarkRead(announcement.id)}
              >
                {markingRead ? 'Marking...' : 'Mark Read'}
              </Button>
            )}

            {mode === 'feed' && onAcknowledge && (
              <AcknowledgementButton
                announcement={announcement}
                onAcknowledge={onAcknowledge}
                loading={acknowledging}
                errorMessage={ackError}
              />
            )}
          </div>

          {mode === 'manage' && (
            <div className="flex flex-wrap items-center gap-1.5">
              {announcement.status !== 'archived' && onEdit && (
                <Button type="button" size="sm" variant="ghost" disabled={actionPending} onClick={() => onEdit(announcement)}>
                  <Edit3 className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                  Edit
                </Button>
              )}

              {(announcement.status === 'draft' || announcement.status === 'scheduled') && onPublish && (
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  disabled={actionPending}
                  onClick={() => onPublish(announcement)}
                >
                  <Send className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                  Publish Now
                </Button>
              )}

              {announcement.status === 'published' && onTogglePin && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={actionPending}
                  onClick={() => onTogglePin(announcement)}
                >
                  {announcement.isPinned ? (
                    <>
                      <PinOff className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                      Unpin
                    </>
                  ) : (
                    <>
                      <Pin className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                      Pin
                    </>
                  )}
                </Button>
              )}

              {announcement.status !== 'draft' && onViewReceipts && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={actionPending}
                  onClick={() => onViewReceipts(announcement)}
                >
                  <BarChart3 className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                  Receipts
                </Button>
              )}

              {announcement.status !== 'archived' && onArchive && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={actionPending}
                  onClick={() => onArchive(announcement)}
                >
                  <Archive className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                  Archive
                </Button>
              )}

              {onDelete && announcement.status === 'draft' && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                  disabled={actionPending}
                  onClick={() => onDelete(announcement)}
                >
                  <Trash2 className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                  Delete
                </Button>
              )}
            </div>
          )}
        </div>
      </Card.Body>
    </Card>
  );
};

export default AnnouncementCard;
