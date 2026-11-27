// client/src/components/announcements/AnnouncementLoadingSkeleton.jsx
import React from 'react';
import { Card } from '../ui';

export const AnnouncementLoadingSkeleton = ({ count = 3 }) => (
  <div className="space-y-3" aria-busy="true" aria-label="Loading announcements">
    {Array.from({ length: count }).map((_, idx) => (
      <Card key={idx}>
        <Card.Body className="space-y-3 animate-pulse">
          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-2">
              <div className="h-5 w-20 rounded-full bg-slate-200" />
              <div className="h-5 w-24 rounded-full bg-slate-200" />
            </div>
            <div className="h-5 w-16 rounded-full bg-slate-200" />
          </div>
          <div className="h-5 w-3/4 rounded bg-slate-200" />
          <div className="space-y-1.5">
            <div className="h-3.5 w-full rounded bg-slate-100" />
            <div className="h-3.5 w-5/6 rounded bg-slate-100" />
          </div>
          <div className="flex gap-4 pt-1">
            <div className="h-3.5 w-32 rounded bg-slate-100" />
            <div className="h-3.5 w-28 rounded bg-slate-100" />
          </div>
        </Card.Body>
      </Card>
    ))}
  </div>
);

export default AnnouncementLoadingSkeleton;
