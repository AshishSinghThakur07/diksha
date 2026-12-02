// client/src/components/timetables/TimetableGrid.jsx
// Responsive Weekly (Mon-Sun) and Daily schedule view with current-day highlighting.

import React from 'react';
import { Button, Card } from '../ui';
import { Badge, EmptyState } from '../data-display';

export const DAYS = [
  { key: 'MONDAY', label: 'Monday', short: 'Mon' },
  { key: 'TUESDAY', label: 'Tuesday', short: 'Tue' },
  { key: 'WEDNESDAY', label: 'Wednesday', short: 'Wed' },
  { key: 'THURSDAY', label: 'Thursday', short: 'Thu' },
  { key: 'FRIDAY', label: 'Friday', short: 'Fri' },
  { key: 'SATURDAY', label: 'Saturday', short: 'Sat' },
  { key: 'SUNDAY', label: 'Sunday', short: 'Sun' },
];

const JS_DAY_TO_KEY = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];

export const getTodayDayKey = () => JS_DAY_TO_KEY[new Date().getDay()];

const ENTRY_TYPE_VARIANT = {
  class: 'info',
  break: 'warning',
  special: 'success',
};

export const TimetableGrid = ({
  entries = [],
  viewMode = 'weekly',
  selectedDay = getTodayDayKey(),
  canManage = false,
  onEdit,
  onDelete,
}) => {
  const todayKey = getTodayDayKey();
  const visibleDays = viewMode === 'daily' ? DAYS.filter((d) => d.key === selectedDay) : DAYS;

  if (entries.length === 0) {
    return (
      <EmptyState
        headingLevel={3}
        title="No timetable entries found"
        description={canManage ? 'Create a schedule entry to populate this timetable.' : 'No classes are scheduled for this view yet.'}
      />
    );
  }

  return (
    <div className={`grid gap-4 ${viewMode === 'daily' ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4'}`}>
      {visibleDays.map((day) => {
        const dayEntries = entries.filter((e) => e.dayOfWeek === day.key);
        const isToday = day.key === todayKey;

        return (
          <Card key={day.key} className={isToday ? 'min-w-0 border-slate-400' : 'min-w-0'}>
            <Card.Header className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-900">{day.label}</h3>
                {isToday && <Badge variant="info">Today</Badge>}
              </div>
              <span className="text-xs tabular-nums text-muted" aria-label={`${dayEntries.length} sessions`}>{dayEntries.length}</span>
            </Card.Header>
            <Card.Body className="space-y-3">
              {dayEntries.length === 0 ? (
                <p className="text-xs text-slate-400">No scheduled sessions</p>
              ) : (
                dayEntries.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-lg border p-3 text-sm ${
                      item.status === 'inactive' ? 'border-slate-200 bg-slate-50 opacity-70' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <span className="whitespace-nowrap font-mono text-xs font-semibold tabular-nums text-ink">
                        {item.startTime} – {item.endTime}
                      </span>
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge variant={ENTRY_TYPE_VARIANT[item.entryType] || 'default'}>
                          {item.entryType}
                        </Badge>
                        {item.status === 'inactive' && <Badge variant="secondary">Inactive</Badge>}
                      </div>
                    </div>

                    <p className="mt-1.5 break-words font-semibold text-ink">
                      {item.subject?.name || item.title || 'Scheduled Session'}
                    </p>

                    <div className="mt-1 space-y-0.5 text-xs text-slate-600">
                      {item.batch && (
                        <p>
                          Batch: <span className="font-medium text-slate-800">{item.batch.name}</span> ({item.batch.batchCode})
                        </p>
                      )}
                      {item.teacher && <p>Teacher: {item.teacher.fullName}</p>}
                      {item.room && <p>Room: {item.room}</p>}
                      {item.description && <p className="text-slate-500">{item.description}</p>}
                    </div>

                    {canManage && (
                      <div className="mt-3 flex justify-end gap-2 border-t border-slate-100 pt-2">
                        <Button size="sm" variant="secondary" onClick={() => onEdit?.(item)}>
                          Edit
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => onDelete?.(item)}>
                          Delete
                        </Button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </Card.Body>
          </Card>
        );
      })}
    </div>
  );
};

export default TimetableGrid;
