// client/src/components/community/CommunityPostCard.jsx
import React, { useState } from 'react';
import {
  Download,
  Edit3,
  Flag,
  Lock,
  MessageSquare,
  Paperclip,
  Pin,
  PinOff,
  Trash2,
  Unlock,
} from 'lucide-react';
import { Button, Card } from '../ui';
import PinnedPost from './PinnedPost';
import {
  formatAuthorRoleLabel,
  formatDateTimeShort,
  formatFileSize,
  postTypeTone,
} from '../../utils/communityPresentation';
import { describeError, downloadPostAttachment } from '../../services/communityService';

export const CommunityPostCard = ({
  post,
  communityId,
  onOpenThread,
  onEdit,
  onDelete,
  onTogglePin,
  onToggleLock,
  onReport,
  reactionSlot = null,
  actionPending = false,
}) => {
  const [downloadingId, setDownloadingId] = useState(null);
  const [downloadError, setDownloadError] = useState('');

  const handleDownload = async (att) => {
    setDownloadingId(att.attachmentId);
    setDownloadError('');
    try {
      await downloadPostAttachment(communityId, att.attachmentId, att.originalName);
    } catch (err) {
      setDownloadError(`Could not download "${att.originalName}": ${describeError(err).message}`);
    } finally {
      setDownloadingId(null);
    }
  };

  const isStaffAuthor = ['TUTOR', 'BRANCH_ADMIN', 'INSTITUTE_ADMIN', 'teacher', 'admin', 'owner'].includes(
    post.author?.role
  );

  return (
    <Card className={post.isPinned ? 'border-primary-300 bg-primary-50/10' : ''}>
      <Card.Body className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {post.isPinned && <PinnedPost />}
            <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${postTypeTone(post.postType)}`}>
              {post.postType}
            </span>
            {post.isLocked && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                <Lock className="h-3 w-3" aria-hidden="true" />
                Locked
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
            <span className="font-semibold text-slate-800">{post.author?.fullName || 'Community Member'}</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                isStaffAuthor ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {formatAuthorRoleLabel(post.author?.role)}
            </span>
            <span>· {formatDateTimeShort(post.createdAt)}</span>
            {post.editedAt && <span className="italic text-slate-400">(edited)</span>}
          </div>
        </div>

        <div className="space-y-1.5">
          {post.title && (
            <button
              type="button"
              onClick={() => onOpenThread?.(post)}
              className="text-left text-base font-semibold text-slate-900 hover:text-primary-700 focus:outline-none focus:underline"
            >
              {post.title}
            </button>
          )}
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{post.content}</p>
        </div>

        {post.attachments?.length > 0 && (
          <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Paperclip className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              Study Attachments ({post.attachments.length})
            </p>
            {downloadError && <p className="text-xs font-medium text-rose-600">{downloadError}</p>}
            <div className="flex flex-wrap gap-2">
              {post.attachments.map((att) => (
                <Button
                  key={att.attachmentId}
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={downloadingId === att.attachmentId}
                  onClick={() => handleDownload(att)}
                >
                  <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  <span className="max-w-[180px] truncate">{att.originalName}</span>
                  <span className="ml-1 text-[11px] text-slate-500">({formatFileSize(att.sizeBytes)})</span>
                </Button>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {reactionSlot}

            <Button type="button" size="sm" variant="secondary" onClick={() => onOpenThread?.(post)}>
              <MessageSquare className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Comments ({post.commentCount ?? 0})
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {post.canPin && onTogglePin && (
              <Button type="button" size="sm" variant="ghost" disabled={actionPending} onClick={() => onTogglePin(post)}>
                {post.isPinned ? (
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

            {post.canLock && onToggleLock && (
              <Button type="button" size="sm" variant="ghost" disabled={actionPending} onClick={() => onToggleLock(post)}>
                {post.isLocked ? (
                  <>
                    <Unlock className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                    Unlock
                  </>
                ) : (
                  <>
                    <Lock className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                    Lock
                  </>
                )}
              </Button>
            )}

            {post.canEdit && onEdit && (
              <Button type="button" size="sm" variant="ghost" disabled={actionPending} onClick={() => onEdit(post)}>
                <Edit3 className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                Edit
              </Button>
            )}

            {post.canReport && onReport && (
              <Button type="button" size="sm" variant="ghost" disabled={actionPending} onClick={() => onReport('post', post)}>
                <Flag className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                Report
              </Button>
            )}

            {post.canDelete && onDelete && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                disabled={actionPending}
                onClick={() => onDelete(post)}
              >
                <Trash2 className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                Delete
              </Button>
            )}
          </div>
        </div>
      </Card.Body>
    </Card>
  );
};

export default CommunityPostCard;
