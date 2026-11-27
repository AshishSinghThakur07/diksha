// client/src/components/community/CommunityLoadingSkeleton.jsx
import React from 'react';
import { Card } from '../ui';

export const CommunityLoadingSkeleton = ({ count = 3 }) => (
  <div className="space-y-3" aria-busy="true" aria-label="Loading batch community">
    {Array.from({ length: count }).map((_, idx) => (
      <Card key={idx}>
        <Card.Body className="space-y-3 p-4 animate-pulse">
          <div className="flex items-center justify-between gap-2">
            <div className="h-5 w-28 rounded-full bg-slate-200" />
            <div className="h-4 w-36 rounded bg-slate-100" />
          </div>
          <div className="h-5 w-2/3 rounded bg-slate-200" />
          <div className="space-y-1.5">
            <div className="h-3.5 w-full rounded bg-slate-100" />
            <div className="h-3.5 w-4/5 rounded bg-slate-100" />
          </div>
          <div className="flex gap-2 pt-2">
            <div className="h-7 w-16 rounded-full bg-slate-200" />
            <div className="h-7 w-20 rounded-full bg-slate-200" />
            <div className="h-7 w-24 rounded-full bg-slate-100" />
          </div>
        </Card.Body>
      </Card>
    ))}
  </div>
);

export default CommunityLoadingSkeleton;
