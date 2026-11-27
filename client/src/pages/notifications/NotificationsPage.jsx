// client/src/pages/notifications/NotificationsPage.jsx
// Full-page Notification Center and alert management hub (Module 25).

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import {
  listNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  archiveNotification,
  deleteNotification,
} from '../../services/notificationService';
import {
  NotificationCard,
  NotificationPreferencesModal,
  NotificationBroadcastModal,
} from '../../components/notifications';

const TABS = [
  { id: 'all',            label: 'All' },
  { id: 'unread',         label: 'Unread Only' },
  { id: 'announcement',   label: 'Announcements' },
  { id: 'assignment',     label: 'Assignments' },
  { id: 'study_material', label: 'Study Material' },
  { id: 'attendance',     label: 'Attendance' },
  { id: 'system',         label: 'System' },
  { id: 'archived',       label: 'Archived' },
];

export const NotificationsPage = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [page, setPage] = useState(1);
  const [prefsModalOpen, setPrefsModalOpen] = useState(false);
  const [broadcastModalOpen, setBroadcastModalOpen] = useState(false);

  // Derive query filters from active tab
  const isUnreadOnly = activeTab === 'unread';
  const isArchived = activeTab === 'archived';
  const categoryFilter = ['announcement', 'assignment', 'study_material', 'attendance', 'system'].includes(activeTab)
    ? activeTab
    : undefined;

  const queryParams = {
    page,
    limit: 15,
    unreadOnly: isUnreadOnly || undefined,
    archived: isArchived || undefined,
    category: categoryFilter,
    priority: priorityFilter || undefined,
  };

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['notifications', 'list', queryParams],
    queryFn: () => listNotifications(queryParams),
    staleTime: 10000,
  });

  const markReadMutation = useMutation({
    mutationFn: (id) => markNotificationAsRead(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => markAllNotificationsAsRead(categoryFilter),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const archiveMutation = useMutation({
    mutationFn: (id) => archiveNotification(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => deleteNotification(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const notifications = data?.data || [];
  const meta = data?.meta || { total: 0, totalPages: 1, unreadCount: 0 };
  const userRole = user?.role || 'student';
  const isStaff = ['owner', 'admin', 'teacher', 'super_admin'].includes(userRole);

  const handleTabChange = (tabId) => {
    setActiveTab(tabId);
    setPage(1);
  };

  return (
    <DashboardLayout>
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Page Header */}
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                Notification Center
              </h1>
              {meta.unreadCount > 0 && (
                <span className="text-xs font-bold text-white bg-rose-600 px-2 py-0.5 rounded-full">
                  {meta.unreadCount} unread
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Real-time alerts, class circulars, homework assignments, and academic updates.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {meta.unreadCount > 0 && (
              <button
                type="button"
                onClick={() => markAllReadMutation.mutate()}
                disabled={markAllReadMutation.isPending}
                className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors disabled:opacity-50"
              >
                Mark All Read
              </button>
            )}

            {isStaff && (
              <button
                type="button"
                onClick={() => setBroadcastModalOpen(true)}
                className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs transition-colors"
              >
                + Broadcast Alert
              </button>
            )}

            <button
              type="button"
              onClick={() => setPrefsModalOpen(true)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 transition-colors"
            >
              <svg className="w-4 h-4 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
              <span>Preferences</span>
            </button>
          </div>
        </div>

        {/* Tab & Filter Bar */}
        <div className="bg-white rounded-xl border border-slate-200/90 p-2 shadow-2xs">
          <div className="flex items-center justify-between flex-wrap gap-2">
            {/* Scrollable Tabs */}
            <div className="flex items-center gap-1 overflow-x-auto custom-scrollbar pb-1 sm:pb-0">
              {TABS.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleTabChange(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                      isActive
                        ? 'bg-primary-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Priority filter dropdown */}
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[11px] font-medium text-slate-500">Priority:</span>
              <select
                value={priorityFilter}
                onChange={(e) => {
                  setPriorityFilter(e.target.value);
                  setPage(1);
                }}
                className="text-xs py-1 px-2.5 rounded-lg border border-slate-200 bg-white text-slate-700 focus:ring-1 focus:ring-primary-500"
              >
                <option value="">All Priorities</option>
                <option value="urgent">Urgent</option>
                <option value="normal">Normal</option>
                <option value="low">Low</option>
              </select>
            </div>
          </div>
        </div>

        {/* Notification Cards List */}
        <div className="space-y-3">
          {isLoading && (
            <div className="py-20 text-center">
              <div className="inline-block animate-spin rounded-full h-8 w-8 border-4 border-slate-200 border-t-primary-600" />
              <p className="text-xs text-slate-500 mt-2 font-medium">Loading notifications...</p>
            </div>
          )}

          {isError && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
              Failed to load notifications: {error?.message || 'Server error'}
            </div>
          )}

          {!isLoading && !isError && notifications.length === 0 && (
            <div className="py-20 bg-white rounded-2xl border border-slate-200/80 text-center p-6">
              <div className="mx-auto w-14 h-14 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mb-3">
                <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                </svg>
              </div>
              <h3 className="text-sm font-bold text-slate-800">No notifications found</h3>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                {activeTab === 'unread'
                  ? "You're all caught up! There are no unread notifications right now."
                  : 'No alerts match the selected tab and filters.'}
              </p>
            </div>
          )}

          {!isLoading &&
            !isError &&
            notifications.map((notif) => (
              <NotificationCard
                key={notif._id}
                notification={notif}
                onMarkRead={(id) => markReadMutation.mutate(id)}
                onArchive={(id) => archiveMutation.mutate(id)}
                onDelete={(id) => deleteMutation.mutate(id)}
              />
            ))}
        </div>

        {/* Pagination controls */}
        {!isLoading && meta.totalPages > 1 && (
          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-slate-500 font-medium">
              Page {meta.page} of {meta.totalPages} ({meta.total} total)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= meta.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}

        {/* Modals */}
        <NotificationPreferencesModal
          isOpen={prefsModalOpen}
          onClose={() => setPrefsModalOpen(false)}
        />
        <NotificationBroadcastModal
          isOpen={broadcastModalOpen}
          onClose={() => setBroadcastModalOpen(false)}
        />
      </div>
    </DashboardLayout>
  );
};

export default NotificationsPage;
