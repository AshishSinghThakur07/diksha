// client/src/services/courseService.js
// Course API calls. The server is the authority: institute scope comes from the session cookie —
// nothing here sends (or could usefully forge) an institute id.

import api from './api';
import { describeError } from '../utils/describeError';

export { describeError };

/** @param {{ search?: string, status?: string, sort?: string, page?: number, limit?: number }} [params] */
export const listCourses = async (params = {}) => {
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined));
  const response = await api.get('/courses', { params: clean });
  return response.data.data; // { courses, pagination }
};

export const getCourse = async (courseId) => {
  const response = await api.get(`/courses/${encodeURIComponent(courseId)}`);
  return response.data.data.course;
};

export const createCourse = async (payload) => {
  const response = await api.post('/courses', payload);
  return response.data.data.course;
};

export const updateCourse = async (courseId, payload) => {
  const response = await api.patch(`/courses/${encodeURIComponent(courseId)}`, payload);
  return response.data.data.course;
};

export const archiveCourse = async (courseId, reason = '') => {
  const response = await api.post(`/courses/${encodeURIComponent(courseId)}/archive`, reason ? { reason } : {});
  return response.data.data.course;
};

export const restoreCourse = async (courseId) => {
  const response = await api.post(`/courses/${encodeURIComponent(courseId)}/restore`, {});
  return response.data.data.course;
};

// ─── Course ↔ Subject relationship (syllabus) ──────────────────────────────────
export const listCourseSubjects = async (courseId) => {
  const response = await api.get(`/courses/${encodeURIComponent(courseId)}/subjects`);
  return response.data.data; // { course, subjects }
};

export const attachSubjectToCourse = async (courseId, { subjectId, order, metadata }) => {
  const response = await api.post(`/courses/${encodeURIComponent(courseId)}/subjects`, { subjectId, order, metadata });
  return response.data.data.link;
};

export const updateCourseSubjectLink = async (courseId, linkId, payload) => {
  const response = await api.patch(`/courses/${encodeURIComponent(courseId)}/subjects/${encodeURIComponent(linkId)}`, payload);
  return response.data.data.link;
};

/** @param {string[]} subjectIds  the new 1..N order, naming every currently-active subject of the course */
export const reorderCourseSubjects = async (courseId, subjectIds) => {
  const response = await api.patch(`/courses/${encodeURIComponent(courseId)}/subjects/reorder`, { order: subjectIds });
  return response.data.data; // { course, subjects }
};

export const detachSubjectFromCourse = async (courseId, linkId, reason = '') => {
  const response = await api.post(`/courses/${encodeURIComponent(courseId)}/subjects/${encodeURIComponent(linkId)}/detach`, reason ? { reason } : {});
  return response.data.data.link;
};
