// client/src/pages/learning/OfflineFallbackPage.jsx
// /offline — Dedicated in-app offline fallback route (Module 23).

import React from 'react';
import { Link } from 'react-router-dom';
import { WifiOff } from 'lucide-react';
import { Button, Card, PageTitle } from '../../components/ui';

export const OfflineFallbackPage = () => (
  <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
    <Card className="max-w-md w-full text-center">
      <Card.Body className="space-y-4 py-8">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
          <WifiOff className="h-6 w-6" />
        </div>
        <PageTitle>Offline Mode</PageTitle>
        <p className="text-sm text-slate-600">
          You do not have an active internet connection right now. Saved offline materials remain available in your Offline Library.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button type="button" variant="primary" onClick={() => window.location.reload()}>
            Retry Connection
          </Button>
          <Link to="/dashboard/learn/offline">
            <Button type="button" variant="secondary">Open Offline Library</Button>
          </Link>
        </div>
      </Card.Body>
    </Card>
  </div>
);

export default OfflineFallbackPage;
