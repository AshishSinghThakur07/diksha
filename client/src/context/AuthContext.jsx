// client/src/context/AuthContext.jsx
// Global authentication context and provider

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { getCurrentUser, loginUser, signupUser, logoutUser } from '../services/authService';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true); // true during initial auth check
  const [error, setError] = useState(null);

  // Check if user is already authenticated on app load
  const checkAuth = useCallback(async () => {
    try {
      setLoading(true);
      const data = await getCurrentUser();
      setUser(data.data.user);
    } catch {
      // Not authenticated — that is fine
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  const login = async (credentials) => {
    setError(null);
    const data = await loginUser(credentials);
    setUser(data.data.user);
    return data;
  };

  const signup = async (formData) => {
    setError(null);
    const data = await signupUser(formData);
    setUser(data.data.user);
    return data;
  };

  const logout = async () => {
    try {
      await logoutUser();
    } catch {
      // Even if API fails, clear local state
    } finally {
      setUser(null);
    }
  };

  const clearError = () => setError(null);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        error,
        setError,
        clearError,
        login,
        signup,
        logout,
        isAuthenticated: !!user,
        checkAuth,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

// Custom hook for consuming auth context
export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export default AuthContext;
