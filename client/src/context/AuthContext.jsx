// client/src/context/AuthContext.jsx
// Global authentication context and provider

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { getCurrentUser, loginUser, signupUser, logoutUser } from '../services/authService';
import { makeAccountKey } from '../utils/offlineStorage';
import { clearClientSessionCaches } from '../utils/sessionCleanup';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true); // true during initial auth check
  const [error, setError] = useState(null);
  const lastAccountKeyRef = useRef(null);

  const applyAuthenticatedUser = useCallback(async (nextUser) => {
    const nextKey = makeAccountKey(nextUser);
    const prevKey = lastAccountKeyRef.current;
    if (prevKey && nextKey && prevKey !== nextKey) {
      await clearClientSessionCaches({ previousAccountKey: prevKey, purgeAllOffline: false });
    }
    lastAccountKeyRef.current = nextKey;
    setUser(nextUser);
  }, []);

  // Check if user is already authenticated on app load
  const checkAuth = useCallback(async () => {
    try {
      setLoading(true);
      const data = await getCurrentUser();
      await applyAuthenticatedUser(data.data.user);
    } catch {
      // Not authenticated — that is fine
      lastAccountKeyRef.current = null;
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [applyAuthenticatedUser]);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  const login = async (credentials) => {
    setError(null);
    const data = await loginUser(credentials);
    await applyAuthenticatedUser(data.data.user);
    return data;
  };

  const signup = async (formData) => {
    setError(null);
    const data = await signupUser(formData);
    await applyAuthenticatedUser(data.data.user);
    return data;
  };

  const logout = async () => {
    const prevKey = lastAccountKeyRef.current;
    try {
      await logoutUser();
    } catch {
      // Even if API fails, clear local state
    } finally {
      lastAccountKeyRef.current = null;
      await clearClientSessionCaches({ previousAccountKey: prevKey, purgeAllOffline: true });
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
