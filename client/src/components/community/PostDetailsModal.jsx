// client/src/components/community/PostDetailsModal.jsx
import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Lock, MessageSquare, Paperclip, RefreshCw } from 'lucide-react';
import { Button } from '../ui';
import { Alert, Modal } from '../feedback';
import PinnedPost from './PinnedPost';
import ReactionBar from './ReactionBar';
import CommentComposer from './CommentComposer';
import CommunityComment from './CommunityComment';
import {
  formatAuthorRoleLabel,
  formatDateTimeShort,
  formatFileSize,
  postTypeTone,
} from '../../utils/communityPresentation';
import {
  createComment,
  describeError,
  downloadPostAttachment,
  getPostById,
  listPostComments,
} from '../../services/communityService';

export const PostDetailsModal = ({
  communityId,
  postId,
  initialPost = null,
  capabilities = {},
  isOpen = false,
  onClose,
  onPostUpdated,
  onReport,
}) => {
  const [post, setPost] = useState(initialPost);
  const [commentsData, setCommentsData] = useState({ comments: [], pagination: { page: 1, pages: 1, total: 0 } });
  const [commentPage, setCommentPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [commentSaving, setCommentSaving] = useState(false);
  const [commentError, setCommentError] = useState('');
  const [downloadingId, setDownloadingId] = useState(null);
  const [downloadError, setDownloadError] = useState('');

  const loadThread = useCallback(async () => {
    if (!communityId || !postId) return;
    setLoading(true);
    setLoadError('');
    try {
      const [postRes, cmtRes] = await Promise.all([
        getPostById(communityId, postId),
        listPostComments(communityId, postId, { page: commentPage, limit: 20 }),
      ]);
      setPost(postRes.post);
      setCommentsData(cmtRes);
      onPostUpdated?.(postRes.post);
    } catch (err) {
      setLoadError(describeError(err).message);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [communityId, postId, commentPage]);

  useEffect(() => {
    if (!isOpen) return;
    setPost(initialPost);
    setCommentPage(1);
    setCommentError('');
    setDownloadError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, postId]);

  useEffect(() => {
    if (isOpen && communityId && postId) {
      loadThread();
    }
  }, [isOpen, communityId, postId, loadThread]);

  const handleAddComment = async ({ content, clientRequestId }) => {
    setCommentSaving(true);
    setCommentError('');
    try {
      await createComment(communityId, postId, { content, parentCommentId: null, clientRequestId });
      await loadThread();
      return true;
    } catch (err) {
      setCommentError(describeError(err).message);
      return false;
    } finally {
      setCommentSaving(false);
    }
  };

  const handleDownload = async (att) => {
    setDownloadingId(att.attachmentId);
    setDownloadError('');
    try {
      await downloadPostAttachment(communityId, att.attachmentId, att.originalName);
    } catch (err) {
      setDownloadError(`Failed to download "${att.originalName}": ${describeError(err).message}`);
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={post?.title || 'Discussion Thread'}
      size="xl"
    >
      <div className="space-y-5">
        {loadError && (
          <Alert variant="error" title="Could not load discussion">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{loadError}</span>
              <Button type="button" size="sm" variant="secondary" onClick={loadThread}>
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                Retry
              </Button>
            </div>
          </Alert>
        )}

        {loading && !post && (
          <div className="space-y-3 animate-pulse">
            <div className="h-5 w-1/2 rounded bg-slate-200" />
            <div className="h-24 w-full rounded bg-slate-100" />
          </div>
        )}

        {post && (
          <>
            <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {post.isPinned && <PinnedPost />}
                  <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${postTypeTone(post.postType)}`}>
                    {post.postType}
                  </span>
                  {post.isLocked && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                      <Lock className="h-3 w-3" />
                      Thread Locked
                    </span>
                  )}
                </div>

                <div className="text-xs text-slate-600">
                  <strong>{post.author?.fullName}</strong> ({formatAuthorRoleLabel(post.author?.role)}) ·{' '}
                  {formatDateTimeShort(post.createdAt)}
                  {post.editedAt && <span className="ml-1 italic text-slate-400">(edited)</span>}
                </div>
              </div>

              <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-900">{post.content}</div>

              {post.attachments?.length > 0 && (
                <div className="space-y-2 border-t border-slate-200 pt-3">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <Paperclip className="h-3.5 w-3.5 text-slate-400" />
                    Attachments ({post.attachments.length})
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
                        <Download className="mr-1.5 h-3.5 w-3.5" />
                        {att.originalName} ({formatFileSize(att.sizeBytes)})
                      </Button>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-2 border-t border-slate-200">
                <ReactionBar
                  communityId={communityId}
                  targetType="post"
                  targetId={post.id}
                  reactionCounts={post.reactionCounts}
                  myReaction={post.myReaction}
                  canReact={post.canReact}
                  onSynced={() => loadThread()}
                />
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  <MessageSquare className="h-4 w-4 text-slate-500" />
                  Discussion Replies ({post.commentCount ?? commentsData.pagination?.total ?? 0})
                </h4>
              </div>

              {post.isLocked && !capabilities.isStaffModerator ? (
                <Alert variant="warning" title="Thread locked">
                  This discussion thread has been locked by a teacher or administrator. New comments are paused.
                </Alert>
              ) : (
                capabilities.canComment && (
                  <CommentComposer
                    onSubmit={handleAddComment}
                    saving={commentSaving}
                    errorMessage={commentError}
                    placeholder="Add a helpful answer or follow-up comment..."
                  />
                )
              )}

              {commentsData.comments.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-300 px-4 py-6 text-center text-xs text-slate-500">
                  No comments yet. Start the discussion above!
                </p>
              ) : (
                <div className="space-y-3">
                  {commentsData.comments.map((cmt) => (
                    <CommunityComment
                      key={cmt.id}
                      communityId={communityId}
                      postId={post.id}
                      comment={cmt}
                      canReply={capabilities.canReply}
                      postLocked={Boolean(post.isLocked && !capabilities.isStaffModerator)}
                      onThreadChanged={loadThread}
                      onReport={onReport}
                    />
                  ))}
                </div>
              )}

              {(commentsData.pagination?.pages || 1) > 1 && (
                <div className="flex items-center justify-between pt-2 text-xs text-slate-600">
                  <span>
                    Page {commentsData.pagination.page} of {commentsData.pagination.pages}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={commentPage <= 1}
                      onClick={() => setCommentPage((p) => p - 1)}
                    >
                      <ChevronLeft className="mr-1 h-3.5 w-3.5" />
                      Previous
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={commentPage >= commentsData.pagination.pages}
                      onClick={() => setCommentPage((p) => p + 1)}
                    >
                      Next
                      <ChevronRight className="ml-1 h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};

export default PostDetailsModal;
