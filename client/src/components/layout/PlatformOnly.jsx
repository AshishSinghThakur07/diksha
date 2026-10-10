// client/src/components/layout/PlatformOnly.jsx
// Wrap the platform-administration screens (plans, every institute's subscription). For anyone who is not a platform
// administrator it renders a plain "not for you" state INSTEAD of the screen, so an institute owner who types /platform/... never
// sees a management screen, a "New plan" button or — worse — their own data under a platform heading.
//
// This is a UI convenience only. The API refuses every platform action to everyone else (403), ignores the X-Institute-Id header for
// them, and the matrix tests prove it; hiding the screen just removes the confusion.

import React from 'react';
import { Link } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { EmptyState } from '../data-display';
import { useAuth } from '../../context/AuthContext';

export const PlatformOnly = ({ children }) => {
  const { user } = useAuth();
  if (user && user.role === 'super_admin') return children;

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-3xl">
        <EmptyState
          headingLevel={1}
          title="This area is for platform administrators"
          description="You do not have access to it. Your own plan and usage are on the Subscription page."
          action={<Link to="/dashboard" className="text-sm font-medium text-primary-700 hover:underline">Back to the dashboard</Link>}
        />
      </div>
    </DashboardLayout>
  );
};

export default PlatformOnly;
