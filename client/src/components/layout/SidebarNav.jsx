// client/src/components/layout/SidebarNav.jsx
import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { NAVIGATION_CONFIG } from '../../constants/navigation';

/**
 * Helper to get role navigation with fallback
 */
export const getNavigationForRole = (role = 'owner') => {
  const key = String(role).toLowerCase();
  // own keys only: a role such as "constructor" must not resolve to something inherited from Object.prototype
  return (Object.hasOwn(NAVIGATION_CONFIG, key) && NAVIGATION_CONFIG[key]) || NAVIGATION_CONFIG.owner;
};

/**
 * Reusable Sidebar Navigation List
 */
export const SidebarNav = ({ role = 'owner', onItemClick, className = '' }) => {
  const location = useLocation();
  const items = getNavigationForRole(role);

  return (
    <nav aria-label="Main navigation" className={`space-y-1 ${className}`}>
      {items.map((item) => {
        // Exact match for the dashboard root; prefix match elsewhere so /dashboard/branches/123 keeps "Branches" active
        const isActive =
          location.pathname === item.path ||
          (item.path !== '/dashboard' && location.pathname.startsWith(`${item.path}/`));

        // A destination that does not exist yet is NOT a link: it is shown, labelled, and cannot be followed.
        if (item.comingSoon) {
          return (
            <div
              key={item.path}
              aria-disabled="true"
              className="flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium text-slate-500 cursor-not-allowed select-none"
            >
              <div className="flex items-center gap-3">
                <span className="text-slate-300">{item.icon}</span>
                <span>{item.label}</span>
              </div>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                Soon<span className="sr-only"> — not available yet</span>
              </span>
            </div>
          );
        }

        return (
          <Link
            key={item.path}
            to={item.path}
            onClick={onItemClick}
            aria-current={isActive ? 'page' : undefined}
            className={`relative flex min-h-10 items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors focus-ring ${
              isActive
                ? 'bg-slate-100 text-ink font-semibold before:absolute before:inset-y-2 before:left-0 before:w-[2px] before:rounded-full before:bg-ink'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <div className="flex items-center gap-3">
              <span className={isActive ? 'text-primary-600' : 'text-slate-400'}>
                {item.icon}
              </span>
              <span>{item.label}</span>
            </div>
            {item.badge && (
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                {item.badge}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
};

export default SidebarNav;
