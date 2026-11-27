// client/src/services/communityService.js
// Frontend REST API client for Batch Communities & Discussions (/api/communities, Module 20).

import api from './api';
import { describeError } from '../utils/describeError';

export { describeError };

const cleanParams = (params = {}) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined));

export const listCommunities = async (params = {}) => {
  const res = await api.get('/communities', { params: cleanParams(params) });
  return res.data.data;
};

export const getCommunityDetails = async (communityId) => {
  const res = await api.get(`/communities/${encodeURIComponent(communityId)}`);
  return res.data.data;
};

export const updateCommunitySettings = async (communityId, payload) => {
  const res = await api.patch(`/communities/${encodeURIComponent(communityId)}`, payload);
  return res.data.data;
};

export const getCommunityFeed = async (communityId, params = {}) => {
  const res = await api.get(`/communities/${encodeURIComponent(communityId)}/feed`, { params: cleanParams(params) });
  return res.data.data;
};

export const getPostById = async (communityId, postId) => {
  const res = await api.get(`/communities/${encodeURIComponent(communityId)}/posts/${encodeURIComponent(postId)}`);
  return res.data.data;
};

export const createPost = async (communityId, payload) => {
  const res = await api.post(`/communities/${encodeURIComponent(communityId)}/posts`, payload);
  return res.data.data.post;
};

export const updatePost = async (communityId, postId, payload) => {
  const res = await api.patch(`/communities/${encodeURIComponent(communityId)}/posts/${encodeURIComponent(postId)}`, payload);
  return res.data.data.post;
};

export const deletePost = async (communityId, postId, payload = {}) => {
  const res = await api.delete(`/communities/${encodeURIComponent(communityId)}/posts/${encodeURIComponent(postId)}`, {
    data: payload,
  });
  return res.data.data;
};

export const uploadPostAttachment = async (communityId, postId, file) => {
  const formData = new FormData();
  formData.append('file', file);
  const res = await api.post(
    `/communities/${encodeURIComponent(communityId)}/posts/${encodeURIComponent(postId)}/attachments`,
    formData,
    {
      headers: { 'Content-Type': undefined },
      timeout: 30000,
    }
  );
  return res.data.data.attachment;
};

export const downloadPostAttachment = async (communityId, attachmentId, filename = 'attachment') => {
  const res = await api.get(
    `/communities/${encodeURIComponent(communityId)}/attachments/${encodeURIComponent(attachmentId)}/download`,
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

export const deletePostAttachment = async (communityId, postId, attachmentId) => {
  const res = await api.delete(
    `/communities/${encodeURIComponent(communityId)}/posts/${encodeURIComponent(postId)}/attachments/${encodeURIComponent(attachmentId)}`
  );
  return res.data.data;
};

export const listPostComments = async (communityId, postId, params = {}) => {
  const res = await api.get(
    `/communities/${encodeURIComponent(communityId)}/posts/${encodeURIComponent(postId)}/comments`,
    { params: cleanParams(params) }
  );
  return res.data.data;
};

export const createComment = async (communityId, postId, payload) => {
  const res = await api.post(
    `/communities/${encodeURIComponent(communityId)}/posts/${encodeURIComponent(postId)}/comments`,
    payload
  );
  return res.data.data.comment;
};

export const updateComment = async (communityId, commentId, payload) => {
  const res = await api.patch(
    `/communities/${encodeURIComponent(communityId)}/comments/${encodeURIComponent(commentId)}`,
    payload
  );
  return res.data.data.comment;
};

export const deleteComment = async (communityId, commentId, payload = {}) => {
  const res = await api.delete(
    `/communities/${encodeURIComponent(communityId)}/comments/${encodeURIComponent(commentId)}`,
    { data: payload }
  );
  return res.data.data;
};

export const upsertReaction = async (communityId, payload) => {
  const res = await api.post(`/communities/${encodeURIComponent(communityId)}/reactions`, payload);
  return res.data.data;
};

export const removeReaction = async (communityId, { targetType, targetId }) => {
  const res = await api.delete(`/communities/${encodeURIComponent(communityId)}/reactions`, {
    params: { targetType, targetId },
  });
  return res.data.data;
};

export const submitReport = async (communityId, payload) => {
  const res = await api.post(`/communities/${encodeURIComponent(communityId)}/reports`, payload);
  return res.data.data;
};

export const listModerationQueue = async (communityId, params = {}) => {
  const res = await api.get(`/communities/${encodeURIComponent(communityId)}/moderation`, {
    params: cleanParams(params),
  });
  return res.data.data;
};

export const reviewReport = async (communityId, reportId, payload) => {
  const res = await api.patch(
    `/communities/${encodeURIComponent(communityId)}/moderation/${encodeURIComponent(reportId)}`,
    payload
  );
  return res.data.data;
};
