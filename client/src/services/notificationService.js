// client/src/services/notificationService.js
// Frontend REST API client for /api/notifications (Module 25).

import api from './api';
import { describeError } from '../utils/describeError';

export { describeError };

const cleanParams = (params = {}) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined));

export const listNotifications = async (params = {}) => {
  const res = await api.get('/notifications', { params: cleanParams(params) });
  return res.data;
};

export const getUnreadNotificationCount = async () => {
  const res = await api.get('/notifications/unread-count');
  return res.data.data.unreadCount;
};

export const markNotificationAsRead = async (id) => {
  const res = await api.patch(`/notifications/${encodeURIComponent(id)}/read`);
  return res.data.data;
};

export const markAllNotificationsAsRead = async (category = null) => {
  const res = await api.post(
    '/notifications/mark-all-read',
    {},
    { params: category ? { category } : {} }
  );
  return res.data.data;
};

export const archiveNotification = async (id) => {
  const res = await api.patch(`/notifications/${encodeURIComponent(id)}/archive`);
  return res.data.data;
};

export const deleteNotification = async (id) => {
  const res = await api.delete(`/notifications/${encodeURIComponent(id)}`);
  return res.data.data;
};

export const getNotificationPreferences = async () => {
  const res = await api.get('/notifications/preferences');
  return res.data.data;
};

export const updateNotificationPreferences = async (payload) => {
  const res = await api.put('/notifications/preferences', payload);
  return res.data.data;
};

export const subscribeToPush = async (payload) => {
  const res = await api.post('/notifications/push/subscribe', payload);
  return res.data.data;
};

export const unsubscribeFromPush = async (endpoint) => {
  const res = await api.post('/notifications/push/unsubscribe', { endpoint });
  return res.data.data;
};

export const sendBroadcastNotification = async (payload) => {
  const res = await api.post('/notifications/send', payload);
  return res.data.data;
};
