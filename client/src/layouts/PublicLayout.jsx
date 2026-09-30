// client/src/layouts/PublicLayout.jsx
import React from 'react';
import { Link, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Button } from '../components/ui/Button';

export const PublicLayout = () => {
  const { user, logout } = useAuth();

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Public Navbar */}
      <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2">
            <span className="text-xl sm:text-2xl font-extrabold text-primary-700 tracking-tight">DIKSHA</span>
            <span className="hidden sm:inline-block text-[11px] font-semibold tracking-wider uppercase px-2 py-0.5 rounded bg-primary-50 text-primary-700 border border-primary-100">
              Coaching SaaS
            </span>
          </Link>

          <div className="flex items-center gap-3">
            <Link to="/design-system" className="text-xs sm:text-sm font-medium text-slate-600 hover:text-primary-600 transition-colors">
              UI System
            </Link>
            {user ? (
              <div className="flex items-center gap-2.5">
                <Link to="/dashboard">
                  <Button size="sm" variant="outline">Dashboard</Button>
                </Link>
                <Button size="sm" variant="ghost" onClick={logout}>Sign out</Button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Link to="/auth/login">
                  <Button size="sm" variant="ghost">Sign in</Button>
                </Link>
                <Link to="/auth/signup">
                  <Button size="sm">Get started</Button>
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Page Slot */}
      <main className="flex-1">
        <Outlet />
      </main>

      {/* Simple Footer */}
      <footer className="bg-white border-t border-slate-200 py-6 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4">
          <p>© {new Date().getFullYear()} DIKSHA Platform. Smart Coaching Institute Management for India.</p>
        </div>
      </footer>
    </div>
  );
};

export default PublicLayout;
