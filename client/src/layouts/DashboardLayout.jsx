// client/src/layouts/DashboardLayout.jsx
import React, { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Avatar } from '../components/data-display/Avatar';
import { Dropdown } from '../components/feedback/Overlays';
import { Drawer } from '../components/feedback/Drawer';
import { SidebarNav } from '../components/layout/SidebarNav';
import { BranchSwitcher } from '../components/branches/BranchSwitcher';
import { useBranches } from '../context/BranchContext';
import { InstallPWAButton } from '../components/feedback/InstallPWAButton';
import { NetworkStatus } from '../components/feedback/NetworkStatus';
import { NotificationBell } from '../components/notifications/NotificationBell';
import { AppearanceControl } from '../components/ui/AppearanceControl';
import { WorkspaceMark } from '../components/ui/WorkspaceMark';
import { useOperations } from '../services/platformOperationsService';

export const DashboardLayout = ({ children, role = 'owner', instituteName: instituteNameProp }) => {
  const { user, logout } = useAuth();
  const { institute } = useBranches();
  const { data: brand } = useOperations('/workspace/branding', undefined, {
    key: user?.instituteId, enabled: Boolean(user && user.role !== 'super_admin'), staleTime: 60_000,
  });
  const instituteName = instituteNameProp || brand?.displayName || institute?.name || 'DIKSHA';
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mainRef = useRef(null);

  const userRole = user?.role || role;

  const profileMenuItems = [
    {
      label: 'My Profile',
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
        </svg>
      ),
      onClick: () => navigate('/account/profile'),
    },
    {
      label: 'UI System',
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
        </svg>
      ),
      onClick: () => navigate('/design-system'),
    },
    { divider: true },
    {
      label: 'Sign out',
      danger: true,
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
        </svg>
      ),
      onClick: logout,
    },
  ];

  return (
    <div className="flex min-h-screen bg-canvas">
      {/* First stop for keyboard users: jump past the sidebar and header (WCAG 2.4.1). It moves focus in code, so the URL stays clean. */}
      <a
        href="#main-content"
        onClick={(event) => {
          event.preventDefault();
          if (mainRef.current) mainRef.current.focus();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-primary-700 focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
      >
        Skip to main content
      </a>

      {/* Desktop Sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 select-none flex-col border-r border-line bg-white lg:flex">
        {/* Brand & Institute Header */}
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <Link to="/dashboard" className="flex items-center gap-2.5">
            <WorkspaceMark brand={brand} className="h-9 w-9 text-sm" />
            <div className="min-w-0">
              <span title={instituteName} className="block max-w-[165px] truncate text-sm font-bold tracking-tight text-ink">{instituteName}</span>
              <span className="block text-xs text-muted">{userRole === 'super_admin' ? 'Platform operations' : 'Institute workspace'}</span>
            </div>
          </Link>
        </div>

        {/* Navigation List via Modular Component */}
        <div className="custom-scrollbar flex-1 overflow-y-auto overscroll-y-contain px-3 py-4">
          <SidebarNav role={userRole} />
        </div>

        {/* Sidebar Footer / User Profile summary */}
        <div className="space-y-3 border-t border-line p-3">
          <div className="flex items-center gap-3 p-2 rounded-lg bg-slate-50 border border-slate-200/60">
            <Avatar name={user?.fullName || 'User'} size="sm" />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-slate-800 truncate">{user?.fullName || 'User'}</p>
              <p className="text-[10px] text-slate-500 uppercase tracking-wider truncate">{userRole}</p>
            </div>
          </div>
          <AppearanceControl />
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navbar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-2 border-b border-line bg-white/95 px-3 backdrop-blur-sm sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-muted hover:bg-canvas focus-ring lg:hidden"
              aria-label="Open sidebar menu"
              aria-haspopup="dialog"
              aria-expanded={mobileMenuOpen}
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>

            <div className="flex items-center gap-2">
              <span className="hidden min-[400px]:inline-block truncate min-[400px]:max-w-[8rem] sm:max-w-none text-xs sm:text-sm font-semibold text-slate-800" title={instituteName}>
                {instituteName}
              </span>
              <span className="hidden sm:inline-block text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-600 px-2 py-0.5 rounded">
                {userRole}
              </span>
            </div>
          </div>

          <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
            <NetworkStatus />
            <InstallPWAButton />
            <BranchSwitcher />
            <NotificationBell />
            <Link
              to="/design-system"
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-primary-700 bg-primary-50 hover:bg-primary-100 px-2.5 py-1.5 rounded-lg border border-primary-100 transition-colors"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
              <span>Design System</span>
            </Link>

            <Dropdown
              align="right"
              trigger={
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-full p-1 hover:ring-2 hover:ring-slate-200 focus-ring"
                >
                  <span className="sr-only">User menu</span>
                  <Avatar name={user?.fullName || 'User'} size="sm" status="online" />
                </button>
              }
              items={profileMenuItems}
            />
          </div>
        </header>

        {/* Content Area */}
        <main id="main-content" ref={mainRef} tabIndex={-1} className="min-w-0 flex-1 overflow-y-auto p-4 focus:outline-none motion-safe:animate-fadeIn sm:p-6 lg:p-8">
          {children}
        </main>
      </div>

      {/* Mobile Sidebar Drawer */}
      <Drawer
        isOpen={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        title={instituteName}
        position="left"
        size="sm"
      >
        <div className="flex flex-col h-full justify-between">
          <div className="py-2">
            <SidebarNav role={userRole} onItemClick={() => setMobileMenuOpen(false)} />
          </div>

          <div className="space-y-3 border-t border-line pt-4">
            <AppearanceControl />
            <button
              onClick={() => {
                setMobileMenuOpen(false);
                logout();
              }}
              className="w-full text-left text-sm font-medium text-red-600 hover:bg-red-50 p-2.5 rounded-lg flex items-center gap-2"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
              </svg>
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </Drawer>
    </div>
  );
};

export default DashboardLayout;
