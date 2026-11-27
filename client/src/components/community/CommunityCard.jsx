// client/src/components/community/CommunityCard.jsx
import React from 'react';
import { BookOpen, Eye, Lock, MessageSquare, Users } from 'lucide-react';
import { Button, Card } from '../ui';
import { communityStatusMeta } from '../../utils/communityPresentation';

export const CommunityCard = ({ community, selected = false, onSelect }) => {
  const statusInfo = communityStatusMeta(community.status);

  return (
    <Card
      className={`transition-all hover:shadow-md ${
        selected ? 'ring-2 ring-primary-500 border-primary-300 bg-primary-50/15' : ''
      }`}
    >
      <Card.Body className="flex flex-col justify-between gap-3 p-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
              {community.batch?.batchCode || 'BATCH'}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {community.capabilities?.isParentReadOnly && (
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                  <Eye className="h-3 w-3" aria-hidden="true" />
                  Read-only
                </span>
              )}
              <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusInfo.tone}`}>
                {community.status === 'locked' && <Lock className="h-3 w-3" aria-hidden="true" />}
                {statusInfo.label}
              </span>
            </div>
          </div>

          <div>
            <h3 className="text-base font-semibold text-slate-900">{community.title}</h3>
            {community.description && (
              <p className="mt-1 line-clamp-2 text-xs text-slate-600">{community.description}</p>
            )}
          </div>
        </div>

        <div className="space-y-3 border-t border-slate-100 pt-2.5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1">
              <Users className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              {community.batch?.studentCount ?? 0} students · {community.batch?.tutorCount ?? 0} teachers
            </span>
            <span className="inline-flex items-center gap-1">
              <MessageSquare className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              {community.postCount ?? 0} posts
            </span>
            {community.branch && <span>{community.branch.code}</span>}
            {community.academicSession && (
              <span className="inline-flex items-center gap-1">
                <BookOpen className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                {community.academicSession.sessionCode || community.academicSession.name}
              </span>
            )}
          </div>

          <Button
            type="button"
            size="sm"
            variant={selected ? 'primary' : 'secondary'}
            className="w-full"
            onClick={() => onSelect?.(community)}
          >
            {selected ? 'Active Discussion Space' : 'Open Community'}
          </Button>
        </div>
      </Card.Body>
    </Card>
  );
};

export default CommunityCard;
