// client/src/components/community/CommunityComment.jsx
import React, { useState } from 'react';
import { CornerDownRight, Edit3, Flag, Trash2 } from 'lucide-react';
import { Button } from '../ui';
import ReactionBar from './ReactionBar';
import CommentComposer from './CommentComposer';
import { formatAuthorRoleLabel, formatDateTimeShort } from '../../utils/communityPresentation';
import { createComment, deleteComment, describeError, updateComment } from '../../services/communityService';

export const CommunityComment = ({
  communityId,
  postId,
  comment,
  canReply = false,
  postLocked = false,
  onThreadChanged,
  onReport,
  isReply = false,
}) => {
  const [editing, setEditing] = useState(false);
  const [replyOpen, setReplyOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  const handleEditSubmit = async ({ content }) => {
    setBusy(true);
    setActionError('');
    try {
      await updateComment(communityId, comment.id, {
        content,
        expectedUpdatedAt: comment.updatedAt,
      });
      setEditing(false);
      await onThreadChanged?.();
      return true;
    } catch (err) {
      setActionError(describeError(err).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleReplySubmit = async ({ content, clientRequestId }) => {
    setBusy(true);
    setActionError('');
    try {
      await createComment(communityId, postId, {
        content,
        parentCommentId: comment.id,
        clientRequestId,
      });
      setReplyOpen(false);
      await onThreadChanged?.();
      return true;
    } catch (err) {
      setActionError(describeError(err).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    setActionError('');
    try {
      await deleteComment(communityId, comment.id, {});
      await onThreadChanged?.();
    } catch (err) {
      setActionError(describeError(err).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`${isReply ? 'ml-6 border-l-2 border-slate-200 pl-3.5' : ''}`}>
      <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-slate-900">{comment.author?.fullName || 'Member'}</span>
            <span className="rounded bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 border border-slate-200">
              {formatAuthorRoleLabel(comment.author?.role)}
            </span>
            <span className="text-slate-500">{formatDateTimeShort(comment.createdAt)}</span>
            {comment.editedAt && <span className="italic text-slate-400">(edited)</span>}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {!isReply && canReply && !postLocked && (
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setReplyOpen((p) => !p)}>
                <CornerDownRight className="mr-1 h-3 w-3" aria-hidden="true" />
                Reply
              </Button>
            )}
            {comment.canEdit && (
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setEditing((p) => !p)}>
                <Edit3 className="mr-1 h-3 w-3" aria-hidden="true" />
                Edit
              </Button>
            )}
            {comment.canReport && onReport && (
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => onReport('comment', comment)}>
                <Flag className="mr-1 h-3 w-3" aria-hidden="true" />
                Report
              </Button>
            )}
            {comment.canDelete && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-rose-600 hover:bg-rose-50"
                disabled={busy}
                onClick={handleDelete}
              >
                <Trash2 className="mr-1 h-3 w-3" aria-hidden="true" />
                Delete
              </Button>
            )}
          </div>
        </div>

        {editing ? (
          <CommentComposer
            initialValue={comment.content}
            submitLabel="Update"
            onSubmit={handleEditSubmit}
            onCancel={() => setEditing(false)}
            saving={busy}
            errorMessage={actionError}
            compact
          />
        ) : (
          <p className="whitespace-pre-wrap text-sm text-slate-800">{comment.content}</p>
        )}

        {actionError && !editing && (
          <p className="text-xs font-medium text-rose-600" role="alert">
            {actionError}
          </p>
        )}

        <div className="pt-1">
          <ReactionBar
            communityId={communityId}
            targetType="comment"
            targetId={comment.id}
            reactionCounts={comment.reactionCounts}
            myReaction={comment.myReaction}
            canReact={comment.canReact}
            onSynced={() => onThreadChanged?.()}
          />
        </div>

        {replyOpen && (
          <div className="pt-2 border-t border-slate-200">
            <CommentComposer
              placeholder={`Reply to ${comment.author?.fullName || 'comment'}...`}
              submitLabel="Reply"
              onSubmit={handleReplySubmit}
              onCancel={() => setReplyOpen(false)}
              saving={busy}
              errorMessage={actionError}
              compact
            />
          </div>
        )}
      </div>

      {comment.replies?.length > 0 && (
        <div className="mt-2 space-y-2">
          {comment.replies.map((reply) => (
            <CommunityComment
              key={reply.id}
              communityId={communityId}
              postId={postId}
              comment={reply}
              canReply={false}
              postLocked={postLocked}
              onThreadChanged={onThreadChanged}
              onReport={onReport}
              isReply
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default CommunityComment;
