// client/src/services/announcementService.js
// Frontend REST API client for /api/announcements (Module 19).

import api from './api';
import { describeError } from '../utils/describeError';

export { describeError };

const cleanParams = (params = {}) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined));

export const getAnnouncementMetadata = async () => {
  const res = await api.get('/announcements/meta');
  return res.data.data;
};

export const getMyAnnouncementFeed = async (params = {}) => {
  const res = await api.get('/announcements/my-feed', { params: cleanParams(params) });
  return res.data.data;
};

export const getAnnouncementUnreadCount = async () => {
  const res = await api.get('/announcements/unread-count');
  return res.data.data;
};

export const listManagementAnnouncements = async (params = {}) => {
  const res = await api.get('/announcements', { params: cleanParams(params) });
  return res.data.data;
};

export const listScheduledAnnouncements = async (params = {}) => {
  const res = await api.get('/announcements/scheduled', { params: cleanParams(params) });
  return res.data.data;
};

export const getAnnouncementDetails = async (id) => {
  const res = await api.get(`/announcements/${encodeURIComponent(id)}`);
  return res.data.data;
};

export const createAnnouncement = async (payload) => {
  const res = await api.post('/announcements', payload);
  return res.data.data.announcement;
};

export const updateAnnouncement = async (id, payload) => {
  const res = await api.patch(`/announcements/${encodeURIComponent(id)}`, payload);
  return res.data.data.announcement;
};

export const publishAnnouncement = async (id, payload = {}) => {
  const res = await api.post(`/announcements/${encodeURIComponent(id)}/publish`, payload);
  return res.data.data.announcement;
};

export const archiveAnnouncement = async (id, payload = {}) => {
  const res = await api.post(`/announcements/${encodeURIComponent(id)}/archive`, payload);
  return res.data.data.announcement;
};

export const deleteAnnouncement = async (id) => {
  const res = await api.delete(`/announcements/${encodeURIComponent(id)}`);
  return res.data.data;
};

export const markAnnouncementRead = async (id) => {
  const res = await api.post(`/announcements/${encodeURIComponent(id)}/read`, {});
  return res.data.data;
};

export const acknowledgeAnnouncement = async (id) => {
  const res = await api.post(`/announcements/${encodeURIComponent(id)}/acknowledge`, {});
  return res.data.data;
};

export const getAnnouncementReceipts = async (id, params = {}) => {
  const res = await api.get(`/announcements/${encodeURIComponent(id)}/receipts`, { params: cleanParams(params) });
  return res.data.data;
};

export const uploadAnnouncementAttachment = async (announcementId, file) => {
  const formData = new FormData();
  formData.append('file', file);
  const res = await api.post(`/announcements/${encodeURIComponent(announcementId)}/attachments`, formData, {
    headers: { 'Content-Type': undefined },
    timeout: 30000,
  });
  return res.data.data.attachment;
};

export const deleteAnnouncementAttachment = async (announcementId, attachmentId) => {
  const res = await api.delete(
    `/announcements/${encodeURIComponent(announcementId)}/attachments/${encodeURIComponent(attachmentId)}`
  );
  return res.data.data;
};

export const downloadAnnouncementAttachment = async (announcementId, attachmentId, filename = 'attachment') => {
  const res = await api.get(
    `/announcements/${encodeURIComponent(announcementId)}/attachments/${encodeURIComponent(attachmentId)}/download`,
    { responseType: 'blob', timeout: 30000 }
  );
  const url = URL.createObjectURL(res.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};
