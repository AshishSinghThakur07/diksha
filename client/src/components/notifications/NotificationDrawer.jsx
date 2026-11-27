// client/src/components/notifications/NotificationDrawer.jsx
// Quick slide-out drawer for reviewing and clearing recent notifications (Module 25).

import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Drawer } from '../feedback/Drawer';
import {
  listNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
} from '../../services/notificationService';
import {
  getCategoryMeta,
  getPriorityMeta,
  formatRelativeTime,
} from '../../utils/notificationPresentation';

export const NotificationDrawer = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['notifications', 'drawer'],
    queryFn: () => listNotifications({ limit: 10 }),
    enabled: isOpen,
    staleTime: 10000,
  });

  const markReadMutation = useMutation({
    mutationFn: (id) => markNotificationAsRead(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => markAllNotificationsAsRead(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const notifications = data?.data || [];
  const unreadCount = data?.meta?.unreadCount || 0;

  const handleItemClick = async (notif) => {
    if (!notif.read) {
      await markReadMutation.mutateAsync(notif._id);
    }
    onClose();
    if (notif.link) {
      navigate(notif.link);
    }
  };

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title="Notifications"
      position="right"
      size="md"
    >
      <div className="flex flex-col h-full">
        {/* Drawer Header Controls */}
        <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              {unreadCount > 0 ? `${unreadCount} Unread` : 'All caught up'}
            </span>
          </div>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => markAllReadMutation.mutate()}
              disabled={markAllReadMutation.isPending}
              className="text-xs font-medium text-primary-600 hover:text-primary-700 hover:underline disabled:opacity-50"
            >
              Mark all as read
            </button>
          )}
        </div>

        {/* Content list */}
        <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
          {isLoading && (
            <div className="py-12 text-center text-sm text-slate-400">Loading notifications...</div>
          )}

          {!isLoading && notifications.length === 0 && (
            <div className="py-16 text-center">
              <div className="mx-auto w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mb-3">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                </svg>
              </div>
              <p className="text-sm font-medium text-slate-700">No notifications yet</p>
              <p className="text-xs text-slate-400 mt-1">We will notify you when exciting updates arrive.</p>
            </div>
          )}

          {!isLoading &&
            notifications.map((notif) => {
              const catMeta = getCategoryMeta(notif.category);
              const priMeta = getPriorityMeta(notif.priority);

              return (
                <div
                  key={notif._id}
                  onClick={() => handleItemClick(notif)}
                  className={`p-3 rounded-lg border transition-all cursor-pointer text-left ${
                    notif.read
                      ? 'bg-white border-slate-200/80 hover:bg-slate-50'
                      : 'bg-primary-50/40 border-primary-200/70 hover:bg-primary-50/80 shadow-xs'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <span
                      className={`inline-block text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded border ${catMeta.tone}`}
                    >
                      {catMeta.label}
                    </span>
                    <span className="text-[11px] text-slate-400 whitespace-nowrap">
                      {formatRelativeTime(notif.createdAt)}
                    </span>
                  </div>

                  <h4 className={`text-xs font-semibold ${notif.read ? 'text-slate-800' : 'text-slate-900 font-bold'}`}>
                    {notif.title}
                  </h4>
                  <p className="text-xs text-slate-600 line-clamp-2 mt-0.5">{notif.message}</p>

                  <div className="flex items-center justify-between mt-2 pt-1 border-t border-slate-100">
                    <span className={`text-[10px] uppercase font-semibold ${priMeta.tone}`}>
                      {notif.priority !== 'normal' ? priMeta.label : ''}
                    </span>
                    {!notif.read && (
                      <span className="h-1.5 w-1.5 rounded-full bg-primary-600 ring-2 ring-primary-200" />
                    )}
                  </div>
                </div>
              );
            })}
        </div>

        {/* Footer actions */}
        <div className="pt-3 mt-3 border-t border-slate-100 flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              onClose();
              navigate('/dashboard/notifications');
            }}
            className="w-full text-center py-2 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition-colors"
          >
            Open Full Notification Center
          </button>
        </div>
      </div>
    </Drawer>
  );
};
