// client/src/services/feeService.js
// Frontend REST API Client for Institute Fee Management (/api/fees, Module 36).

import api from './api';
import { describeError } from '../utils/describeError';

export { describeError };

const cleanParams = (params = {}) =>
  Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)
  );

// ── Fee Structures ────────────────────────────────────────────────────────────
export const listFeeStructures = async (params = {}) => {
  const res = await api.get('/fees/structures', { params: cleanParams(params) });
  return res.data.data;
};

export const getFeeStructureById = async (id) => {
  const res = await api.get(`/fees/structures/${encodeURIComponent(id)}`);
  return res.data.data;
};

export const createFeeStructure = async (payload) => {
  const res = await api.post('/fees/structures', payload);
  return res.data.data;
};

export const updateFeeStructure = async (id, payload) => {
  const res = await api.patch(`/fees/structures/${encodeURIComponent(id)}`, payload);
  return res.data.data;
};

export const activateFeeStructure = async (id) => {
  const res = await api.post(`/fees/structures/${encodeURIComponent(id)}/activate`, {});
  return res.data.data;
};

export const deactivateFeeStructure = async (id) => {
  const res = await api.post(`/fees/structures/${encodeURIComponent(id)}/deactivate`, {});
  return res.data.data;
};

export const archiveFeeStructure = async (id) => {
  const res = await api.post(`/fees/structures/${encodeURIComponent(id)}/archive`, {});
  return res.data.data;
};

// ── Student Fee Assignments & Ledger ──────────────────────────────────────────
export const assignStudentFee = async (payload) => {
  const res = await api.post('/fees/assignments', payload);
  return res.data.data;
};

export const previewBulkAssignment = async (payload) => {
  const res = await api.post('/fees/assignments/preview', payload);
  return res.data.data;
};

export const bulkAssignFees = async (payload) => {
  const res = await api.post('/fees/assignments/bulk', payload);
  return res.data.data;
};

export const listStudentFees = async (params = {}) => {
  const res = await api.get('/fees/student-fees', { params: cleanParams(params) });
  return res.data.data;
};

export const getStudentFeeById = async (id) => {
  const res = await api.get(`/fees/student-fees/${encodeURIComponent(id)}`);
  return res.data.data;
};

export const getStudentFeeSummary = async (studentId) => {
  const res = await api.get(`/fees/students/${encodeURIComponent(studentId)}/summary`);
  return res.data.data;
};

export const cancelStudentFee = async (id, reason) => {
  const res = await api.post(`/fees/student-fees/${encodeURIComponent(id)}/cancel`, { reason });
  return res.data.data;
};

// ── Installments ──────────────────────────────────────────────────────────────
export const listInstallments = async (params = {}) => {
  const res = await api.get('/fees/installments', { params: cleanParams(params) });
  return res.data.data;
};

export const listOverdueInstallments = async (params = {}) => {
  const res = await api.get('/fees/installments/overdue', { params: cleanParams(params) });
  return res.data.data;
};

export const listUpcomingInstallments = async (params = {}) => {
  const res = await api.get('/fees/installments/upcoming', { params: cleanParams(params) });
  return res.data.data;
};

export const replaceStudentFeeInstallments = async (studentFeeId, installments) => {
  const res = await api.put(`/fees/student-fees/${encodeURIComponent(studentFeeId)}/installments`, {
    installments,
  });
  return res.data.data;
};

export const updateInstallmentDueDate = async (installmentId, dueDate) => {
  const res = await api.patch(`/fees/installments/${encodeURIComponent(installmentId)}/due-date`, {
    dueDate,
  });
  return res.data.data;
};

// ── Concessions, Late Fees & Waivers ──────────────────────────────────────────
export const requestConcession = async (studentFeeId, payload) => {
  const res = await api.post(`/fees/student-fees/${encodeURIComponent(studentFeeId)}/concessions`, payload);
  return res.data.data;
};

export const approveConcession = async (adjustmentId) => {
  const res = await api.post(`/fees/adjustments/${encodeURIComponent(adjustmentId)}/approve`, {});
  return res.data.data;
};

export const rejectConcession = async (adjustmentId, reason) => {
  const res = await api.post(`/fees/adjustments/${encodeURIComponent(adjustmentId)}/reject`, { reason });
  return res.data.data;
};

export const listAdjustments = async (params = {}) => {
  const res = await api.get('/fees/adjustments', { params: cleanParams(params) });
  return res.data.data;
};

export const listFeeAdjustmentHistory = async (studentFeeId) => {
  const res = await api.get(`/fees/student-fees/${encodeURIComponent(studentFeeId)}/adjustments`);
  return res.data.data;
};

export const evaluateInstallmentLateFee = async (installmentId) => {
  const res = await api.post(`/fees/installments/${encodeURIComponent(installmentId)}/evaluate-late-fee`, {});
  return res.data.data;
};

export const evaluateBatchLateFees = async () => {
  const res = await api.post('/fees/installments/evaluate-late-fees', {});
  return res.data.data;
};

export const waiveInstallmentLateFee = async (installmentId, payload) => {
  const res = await api.post(`/fees/installments/${encodeURIComponent(installmentId)}/waive-late-fee`, payload);
  return res.data.data;
};

// ── Student / Parent Self-Service (Sprint 8 endpoints) ────────────────────────
export const getMyStudentFees = async () => {
  const res = await api.get('/fees/me');
  return res.data.data;
};

export const getChildStudentFees = async (studentId) => {
  const res = await api.get(`/fees/children/${encodeURIComponent(studentId)}`);
  return res.data.data;
};
