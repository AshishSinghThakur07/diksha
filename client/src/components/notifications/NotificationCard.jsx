// client/src/components/notifications/NotificationCard.jsx
// Notification item presentation card with quick read, archive, delete, and deep-link actions (Module 25).

import React from 'react';
import { Link } from 'react-router-dom';
import {
  getCategoryMeta,
  getPriorityMeta,
  formatRelativeTime,
} from '../../utils/notificationPresentation';

export const NotificationCard = ({
  notification,
  onMarkRead,
  onArchive,
  onDelete,
}) => {
  const catMeta = getCategoryMeta(notification.category);
  const priMeta = getPriorityMeta(notification.priority);

  return (
    <div
      className={`rounded-xl border p-4 text-left transition-colors ${
        notification.read
          ? 'bg-white border-slate-200/90 hover:border-slate-300'
          : 'bg-primary-50/30 border-primary-200/80 hover:bg-primary-50/60 shadow-xs'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        {/* Left: Category badge & Priority */}
        <div className="flex items-center gap-2 flex-wrap">
          <span
            className={`inline-block text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border ${catMeta.tone}`}
          >
            {catMeta.label}
          </span>
          {notification.priority !== 'normal' && (
            <span className={`text-xs uppercase font-bold tracking-wider ${priMeta.tone}`}>
              {priMeta.label}
            </span>
          )}
          {!notification.read && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary-700 bg-primary-100/70 px-2 py-0.5 rounded-full">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-ink" />
              Unread
            </span>
          )}
        </div>

        {/* Right: Relative Timestamp */}
        <span className="text-xs font-medium text-slate-400 whitespace-nowrap">
          {formatRelativeTime(notification.createdAt)}
        </span>
      </div>

      {/* Title & Message */}
      <div className="mt-2.5">
        <h3 className={`text-sm ${notification.read ? 'font-semibold text-slate-800' : 'font-bold text-slate-900'}`}>
          {notification.title}
        </h3>
        <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-muted">
          {notification.message}
        </p>
      </div>

      {/* Action Toolbar */}
      <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
        <div>
          {notification.link && (
            <Link
              to={notification.link}
              onClick={() => {
                if (!notification.read && typeof onMarkRead === 'function') {
                  onMarkRead(notification._id);
                }
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary-600 hover:text-primary-700 hover:underline"
            >
              <span>View Resource</span>
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
              </svg>
            </Link>
          )}
        </div>

        <div className="flex items-center gap-2">
          {!notification.read && typeof onMarkRead === 'function' && (
            <button
              type="button"
              onClick={() => onMarkRead(notification._id)}
              title="Mark as read"
              className="text-xs font-medium text-slate-500 hover:text-primary-600 p-1.5 rounded-lg hover:bg-slate-100 transition-colors"
            >
              Mark Read
            </button>
          )}

          {!notification.archived && typeof onArchive === 'function' && (
            <button
              type="button"
              onClick={() => onArchive(notification._id)}
              title="Archive notification"
              className="text-xs font-medium text-slate-500 hover:text-amber-600 p-1.5 rounded-lg hover:bg-slate-100 transition-colors"
            >
              Archive
            </button>
          )}

          {typeof onDelete === 'function' && (
            <button
              type="button"
              onClick={() => onDelete(notification._id)}
              title="Delete notification"
              className="text-xs font-medium text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-slate-100 transition-colors"
            >
              Delete
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
