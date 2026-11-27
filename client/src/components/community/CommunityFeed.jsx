// client/src/components/community/CommunityFeed.jsx
import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '../ui';
import { Alert } from '../feedback';
import CommunityPostCard from './CommunityPostCard';

export const CommunityFeed = ({
  communityId,
  posts = [],
  pagination = { page: 1, pages: 1, total: 0 },
  onPageChange,
  onOpenThread,
  onEdit,
  onDelete,
  onTogglePin,
  onToggleLock,
  onReport,
  renderReactionBar,
  actionPendingId = null,
  actionError = '',
  onDismissActionError,
  emptyState = null,
}) => {
  if (!posts.length) {
    return (
      <div className="space-y-3">
        {actionError && (
          <Alert variant="error" title="Action failed" onClose={onDismissActionError}>
            {actionError}
          </Alert>
        )}
        {emptyState}
      </div>
    );
  }

  const page = Number(pagination?.page || 1);
  const totalPages = Number(pagination?.pages ?? 1);

  return (
    <div className="space-y-4">
      {actionError && (
        <Alert variant="error" title="Could not complete action" onClose={onDismissActionError}>
          {actionError}
        </Alert>
      )}

      <div className="space-y-3">
        {posts.map((post) => (
          <CommunityPostCard
            key={post.id}
            post={post}
            communityId={communityId}
            onOpenThread={onOpenThread}
            onEdit={onEdit}
            onDelete={onDelete}
            onTogglePin={onTogglePin}
            onToggleLock={onToggleLock}
            onReport={onReport}
            reactionSlot={renderReactionBar ? renderReactionBar(post) : null}
            actionPending={actionPendingId === post.id}
          />
        ))}
      </div>

      {totalPages > 1 && onPageChange && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600">
          <span>
            Page <strong>{page}</strong> of <strong>{totalPages}</strong> ({pagination.total || posts.length} posts)
          </span>
          <div className="flex items-center gap-2">
            <Button type="button" size="sm" variant="secondary" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
              <ChevronLeft className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
              Previous
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
            >
              Next
              <ChevronRight className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

export default CommunityFeed;
