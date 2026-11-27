// client/src/services/assignmentService.js
// Frontend REST API client for /api/assignments and /api/submissions (Module 24).

import api from './api';
import { describeError } from '../utils/describeError';
import { downloadFile, fetchFilePreviewSource } from './fileService';

export { describeError, downloadFile, fetchFilePreviewSource };

const cleanParams = (params = {}) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined));

export const getAssignmentMeta = async () => {
  const res = await api.get('/assignments/meta');
  return res.data.data;
};

export const listAssignments = async (params = {}) => {
  const res = await api.get('/assignments', { params: cleanParams(params) });
  return res.data.data;
};

export const getStudentAssignments = async (params = {}) => {
  const res = await api.get('/assignments/student/my', { params: cleanParams(params) });
  return res.data.data;
};

export const getParentStudentAssignments = async (params = {}) => {
  const res = await api.get('/assignments/parent/my-students', { params: cleanParams(params) });
  return res.data.data;
};

export const getAssignmentById = async (id) => {
  const res = await api.get(`/assignments/${encodeURIComponent(id)}`);
  return res.data.data.assignment;
};

export const createAssignment = async (payload) => {
  const res = await api.post('/assignments', payload);
  return res.data.data;
};

export const updateAssignment = async (id, payload) => {
  const res = await api.patch(`/assignments/${encodeURIComponent(id)}`, payload);
  return res.data.data.assignment;
};

export const deleteAssignment = async (id) => {
  const res = await api.delete(`/assignments/${encodeURIComponent(id)}`);
  return res.data.data;
};

export const publishAssignment = async (id, payload = {}) => {
  const res = await api.post(`/assignments/${encodeURIComponent(id)}/publish`, payload);
  return res.data.data.assignment;
};

export const closeAssignment = async (id) => {
  const res = await api.post(`/assignments/${encodeURIComponent(id)}/close`, {});
  return res.data.data.assignment;
};

export const archiveAssignment = async (id) => {
  const res = await api.post(`/assignments/${encodeURIComponent(id)}/archive`, {});
  return res.data.data.assignment;
};

export const getMySubmission = async (assignmentId) => {
  const res = await api.get(`/assignments/${encodeURIComponent(assignmentId)}/submission`);
  return res.data.data;
};

export const getMySubmissionHistory = async (assignmentId) => {
  const res = await api.get(`/assignments/${encodeURIComponent(assignmentId)}/submissions/history`);
  return res.data.data;
};

export const submitAssignment = async (assignmentId, payload) => {
  const res = await api.post(`/assignments/${encodeURIComponent(assignmentId)}/submissions`, payload);
  return res.data.data;
};

export const resubmitAssignment = async (submissionId, payload) => {
  const res = await api.patch(`/submissions/${encodeURIComponent(submissionId)}`, payload);
  return res.data.data;
};

export const listAssignmentSubmissions = async (assignmentId, params = {}) => {
  const res = await api.get(`/assignments/${encodeURIComponent(assignmentId)}/submissions`, {
    params: cleanParams(params),
  });
  return res.data.data;
};

export const getSubmissionById = async (submissionId) => {
  const res = await api.get(`/submissions/${encodeURIComponent(submissionId)}`);
  return res.data.data;
};

export const evaluateSubmission = async (submissionId, payload) => {
  const res = await api.post(`/submissions/${encodeURIComponent(submissionId)}/evaluate`, payload);
  return res.data.data.submission;
};

export const updateEvaluation = async (submissionId, payload) => {
  const res = await api.patch(`/submissions/${encodeURIComponent(submissionId)}/evaluation`, payload);
  return res.data.data.submission;
};

export const requestResubmission = async (submissionId, payload) => {
  const res = await api.post(`/submissions/${encodeURIComponent(submissionId)}/request-resubmission`, payload);
  return res.data.data.submission;
};
