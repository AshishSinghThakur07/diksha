// client/src/components/community/CommunityGuidelines.jsx
import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Button, Card } from '../ui';

export const CommunityGuidelines = ({
  community,
  onOpenSettings,
}) => {
  const [expanded, setExpanded] = useState(Boolean(community?.pinnedGuidelines));

  if (!community) return null;

  return (
    <Card className={community.status === 'locked' ? 'border-amber-300 bg-amber-50/40' : 'border-slate-200 bg-slate-50/60'}>
      <Card.Body className="space-y-2 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {community.status === 'locked' ? (
              <Lock className="h-4 w-4 text-amber-700" aria-hidden="true" />
            ) : (
              <ShieldCheck className="h-4 w-4 text-primary-600" aria-hidden="true" />
            )}
            <h3 className="text-sm font-semibold text-slate-900">
              {community.status === 'locked'
                ? 'Community Discussion Locked'
                : 'Batch Community Guidelines & Rules'}
            </h3>
          </div>

          <div className="flex items-center gap-2">
            {community.capabilities?.canManage && onOpenSettings && (
              <Button type="button" size="sm" variant="ghost" onClick={onOpenSettings}>
                Edit Rules & Controls
              </Button>
            )}
            <button
              type="button"
              onClick={() => setExpanded((p) => !p)}
              className="inline-flex items-center gap-1 text-xs font-medium text-primary-700 hover:underline"
            >
              {expanded ? (
                <>
                  Hide <ChevronUp className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  Read rules <ChevronDown className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </div>
        </div>

        {community.status === 'locked' && (
          <p className="flex items-center gap-1.5 text-xs font-medium text-amber-800">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
            Posting, commenting, and reactions are paused by a teacher or administrator. Existing discussions remain readable.
          </p>
        )}

        {expanded && (
          <div className="space-y-2 border-t border-slate-200/80 pt-2 text-xs text-slate-700">
            <p className="whitespace-pre-wrap leading-relaxed">{community.guidelines}</p>
            <div className="flex flex-wrap gap-3 text-[11px] text-slate-500">
              <span>Student posts: {community.settings?.allowStudentPosts ? 'Allowed' : 'Teachers/Admins only'}</span>
              <span>· Comments: {community.settings?.allowComments ? 'Open' : 'Paused'}</span>
              <span>· Attachments: {community.settings?.allowAttachments ? 'Enabled (5 MB)' : 'Disabled'}</span>
              <span>· Parent read-only: {community.settings?.allowParentReadOnly ? 'Opted-in' : 'Disabled'}</span>
            </div>
          </div>
        )}
      </Card.Body>
    </Card>
  );
};

export default CommunityGuidelines;
