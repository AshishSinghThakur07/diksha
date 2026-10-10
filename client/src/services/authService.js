// client/src/services/authService.js
// Authentication API calls

import api from './api';

/**
 * Register a new institute and its owner (institute onboarding). role / instituteId are decided by the server.
 * @param {{ instituteName, fullName, email, password, phone?, preferredLanguage? }} data
 */
export const signupUser = async (data) => {
  const response = await api.post('/auth/signup', data);
  return response.data;
};

/**
 * Log in with email and password
 * @param {{ email, password }} credentials
 */
export const loginUser = async (credentials) => {
  const response = await api.post('/auth/login', credentials);
  return response.data;
};

/**
 * Log out the current user
 */
export const logoutUser = async () => {
  const response = await api.post('/auth/logout');
  return response.data;
};

/**
 * Get the currently authenticated user
 */
export const getCurrentUser = async () => {
  const response = await api.get('/auth/me');
  return response.data;
};

/**
 * Request a password reset email
 * @param {{ email }} data
 */
export const forgotPassword = async (data) => {
  const response = await api.post('/auth/forgot-password', data);
  return response.data;
};

/**
 * Reset password with token
 * @param {{ token, password }} data
 */
export const resetPassword = async (data) => {
  const response = await api.post('/auth/reset-password', data);
  return response.data;
};
