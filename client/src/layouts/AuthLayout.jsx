// client/src/layouts/AuthLayout.jsx
import React from 'react';
import { Link, Outlet } from 'react-router-dom';

export const AuthLayout = () => {
  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-50/50 via-slate-50 to-white flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center mb-6">
        <Link to="/" className="inline-block">
          <h1 className="text-3xl font-extrabold text-primary-700 tracking-tight">DIKSHA</h1>
        </Link>
        <p className="mt-1.5 text-xs sm:text-sm text-slate-500">
          Empowering Indian Coaching Institutes
        </p>
      </div>

      <div className="sm:mx-auto sm:w-full sm:max-w-md px-4 sm:px-0">
        <Outlet />
      </div>

      <div className="mt-8 text-center text-xs text-slate-400">
        <Link to="/design-system" className="hover:underline text-slate-500">
          Design System
        </Link>
        <span className="mx-2">•</span>
        <span>Secure Session</span>
      </div>
    </div>
  );
};

export default AuthLayout;
