// client/src/components/dashboard/RefreshButton.jsx
// Reads the dashboard again from the server (nothing is cached, so this is how a user sees what changed since they opened the page).
//
//   • while it works the button is aria-disabled, NOT disabled: a disabled button drops keyboard focus, which would throw a keyboard user
//     back to the top of the page; a second click during a refresh is simply ignored
//   • a polite live region says "Refreshing the dashboard" and then "Dashboard updated", so screen-reader users get the same feedback
//     that sighted users get from the dimmed content

import React, { useEffect, useRef, useState } from 'react';
import { Button } from '../ui';

export const RefreshButton = ({ onRefresh, refreshing }) => {
  const [message, setMessage] = useState('');
  const wasRefreshing = useRef(false);

  useEffect(() => {
    if (refreshing) setMessage('Refreshing the dashboard');
    else if (wasRefreshing.current) setMessage('Dashboard updated');
    wasRefreshing.current = Boolean(refreshing);
  }, [refreshing]);

  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        aria-disabled={refreshing ? 'true' : undefined}
        className={`min-h-[44px] px-4 text-sm ${refreshing ? 'cursor-wait opacity-60' : ''}`}
        onClick={() => {
          if (!refreshing) onRefresh();
        }}
      >
        {refreshing ? 'Refreshing…' : 'Refresh'}
      </Button>
      <span role="status" className="sr-only">{message}</span>
    </>
  );
};

export default RefreshButton;
