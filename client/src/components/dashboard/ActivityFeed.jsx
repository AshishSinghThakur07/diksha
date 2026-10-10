// client/src/components/dashboard/ActivityFeed.jsx
// Recent activity, exactly as the server returned it (newest first, at most ten). Three honest states:
//   unavailable  the section could not be loaded — said so, not shown as "no activity"
//   empty        nothing has happened yet — said so
//   items        an ordered list; each entry has a real <time>, where it came from and (when the source says) who did it
// Nothing is invented: the entries are subscription events and branch creations, the only facts the data can prove.

import React from 'react';
import { Badge } from '../data-display';
import { SectionNote } from './DashboardSection';
import { activityActorLabel, activitySourceLabel, formatActivityTime } from '../../utils/dashboardPresentation';

export const ActivityFeed = ({ activity, emptyText = 'Activity appears here as things happen.' }) => {
  if (!activity || activity.available === false) {
    return <SectionNote tone="unavailable" title="Recent activity is unavailable right now">Try again in a moment. Nothing is wrong with your data.</SectionNote>;
  }
  if (!Array.isArray(activity.items) || activity.items.length === 0) {
    return <SectionNote title="No activity yet">{emptyText}</SectionNote>;
  }

  return (
    <ol className="relative space-y-4 border-l border-slate-200 pl-5" aria-label="Recent activity">
      {activity.items.map((item) => {
        const when = formatActivityTime(item.at);
        const actor = activityActorLabel(item.by);
        return (
          <li key={item.id} className="relative">
            <span className="absolute -left-[1.6rem] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-primary-500 ring-1 ring-primary-200" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-900">
              {item.title}
              {item.detail && <span className="font-normal text-slate-600"> — {item.detail}</span>}
            </p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
              {when && <time dateTime={item.at}>{when}</time>}
              <Badge size="sm">{activitySourceLabel(item.source)}</Badge>
              {actor && <span>{actor}</span>}
            </p>
          </li>
        );
      })}
    </ol>
  );
};

export default ActivityFeed;
