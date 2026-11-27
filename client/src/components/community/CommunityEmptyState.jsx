// client/src/components/community/CommunityEmptyState.jsx
import React from 'react';
import { EyeOff, MessageSquare, Plus, Users } from 'lucide-react';
import { Button } from '../ui';

const VARIANTS = {
  no_communities: {
    icon: Users,
    title: 'No batch communities available',
    message: 'Batch discussion spaces appear automatically once you are enrolled in or assigned to an active batch.',
  },
  parent_disabled: {
    icon: EyeOff,
    title: 'Parent read-only access is currently disabled',
    message: 'Student batch discussions stay private unless your coaching institute enables parent read-only access.',
  },
  feed: {
    icon: MessageSquare,
    title: 'No discussions in this batch yet',
    message: 'Be the first member to ask a question, share a study resource, or open a topic!',
  },
  filtered: {
    icon: MessageSquare,
    title: 'No matching discussions',
    message: 'No posts matched your search or post-category filter.',
  },
};

export const CommunityEmptyState = ({
  variant = 'feed',
  hasActiveFilters = false,
  onClearFilters,
  onCreatePost,
}) => {
  const effective = hasActiveFilters ? VARIANTS.filtered : VARIANTS[variant] || VARIANTS.feed;
  const Icon = effective.icon;

  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
      <div className="mb-3 rounded-full bg-slate-100 p-3 text-slate-500">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </div>
      <h3 className="text-base font-semibold text-slate-900">{effective.title}</h3>
      <p className="mt-1 max-w-md text-sm text-slate-500">{effective.message}</p>

      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {hasActiveFilters && onClearFilters && (
          <Button type="button" size="sm" variant="secondary" onClick={onClearFilters}>
            Clear Filters
          </Button>
        )}
        {!hasActiveFilters && onCreatePost && (
          <Button type="button" size="sm" variant="primary" onClick={onCreatePost}>
            <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Create First Post
          </Button>
        )}
      </div>
    </div>
  );
};

export default CommunityEmptyState;
