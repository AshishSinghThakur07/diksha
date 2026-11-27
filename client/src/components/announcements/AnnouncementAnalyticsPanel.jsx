// client/src/components/announcements/AnnouncementAnalyticsPanel.jsx
import React, { useCallback, useEffect, useState } from 'react';
import { CheckCheck, ChevronLeft, ChevronRight, Eye, RefreshCw, Users } from 'lucide-react';
import { Button, Card } from '../ui';
import ReadReceiptIndicator from './ReadReceiptIndicator';
import AnnouncementErrorState from './AnnouncementErrorState';
import { describeError, getAnnouncementReceipts } from '../../services/announcementService';
import { formatDateTimeShort } from '../../utils/announcementPresentation';

export const AnnouncementAnalyticsPanel = ({ announcementId, announcementTitle = '' }) => {
  const [data, setData] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState(null);
  const [activeBucket, setActiveBucket] = useState('receipts');

  const loadReceipts = useCallback(async () => {
    if (!announcementId) return;
    setLoading(true);
    setErrorState(null);
    try {
      const res = await getAnnouncementReceipts(announcementId, { page, limit: 25 });
      setData(res);
    } catch (err) {
      setErrorState(describeError(err));
    } finally {
      setLoading(false);
    }
  }, [announcementId, page]);

  useEffect(() => {
    setPage(1);
    setActiveBucket('receipts');
  }, [announcementId]);

  useEffect(() => {
    loadReceipts();
  }, [loadReceipts]);

  if (loading && !data) {
    return (
      <div className="space-y-3 animate-pulse">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-20 rounded-lg border border-slate-200 bg-slate-100" />
          ))}
        </div>
        <div className="h-44 rounded-lg border border-slate-200 bg-slate-50" />
      </div>
    );
  }

  if (errorState) {
    return (
      <AnnouncementErrorState
        title="Could not load read & acknowledgement receipts"
        error={errorState}
        onRetry={loadReceipts}
        retrying={loading}
      />
    );
  }

  if (!data) return null;

  const { summary, receipts = [], unreadRecipients = [], pendingAcknowledgementRecipients = [], pagination } = data;
  const totalPages = Number(pagination?.pages || 1);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-slate-900">{data.title || announcementTitle}</h4>
          <p className="text-xs text-slate-500">
            {data.requiresAcknowledgement
              ? 'Read receipts & mandatory acknowledgements tracked per recipient'
              : 'Read receipts tracked per expected audience user'}
          </p>
        </div>
        <Button type="button" size="sm" variant="secondary" disabled={loading} onClick={loadReceipts}>
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card>
          <Card.Body className="p-3.5">
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              Expected Audience
            </p>
            <p className="mt-1 text-xl font-bold text-slate-900">{summary.totalRecipients}</p>
          </Card.Body>
        </Card>

        <Card>
          <Card.Body className="p-3.5">
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              Read Count
            </p>
            <p className="mt-1 text-xl font-bold text-slate-900">
              {summary.viewedCount}
              {summary.readRatePercentage !== null && (
                <span className="ml-1.5 text-xs font-medium text-emerald-700">({summary.readRatePercentage}%)</span>
              )}
            </p>
          </Card.Body>
        </Card>

        <Card>
          <Card.Body className="p-3.5">
            <p className="text-xs font-medium text-slate-500">Unread</p>
            <p className="mt-1 text-xl font-bold text-slate-900">{summary.unreadCount}</p>
          </Card.Body>
        </Card>

        <Card>
          <Card.Body className="p-3.5">
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {data.requiresAcknowledgement ? 'Acknowledged' : 'Ack Tracking'}
            </p>
            {data.requiresAcknowledgement ? (
              <p className="mt-1 text-xl font-bold text-slate-900">
                {summary.acknowledgedCount}
                {summary.acknowledgementRatePercentage !== null && (
                  <span className="ml-1.5 text-xs font-medium text-primary-700">
                    ({summary.acknowledgementRatePercentage}%)
                  </span>
                )}
              </p>
            ) : (
              <p className="mt-1 text-sm font-medium text-slate-500">Optional (Disabled)</p>
            )}
          </Card.Body>
        </Card>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setActiveBucket('receipts')}
          className={`rounded-md px-3 py-1.5 text-xs font-medium ${
            activeBucket === 'receipts' ? 'bg-primary-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
          }`}
        >
          Viewed / Acknowledged ({summary.viewedCount})
        </button>

        <button
          type="button"
          onClick={() => setActiveBucket('unread')}
          className={`rounded-md px-3 py-1.5 text-xs font-medium ${
            activeBucket === 'unread' ? 'bg-primary-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
          }`}
        >
          Unread ({summary.unreadCount})
        </button>

        {data.requiresAcknowledgement && (
          <button
            type="button"
            onClick={() => setActiveBucket('pending_ack')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${
              activeBucket === 'pending_ack'
                ? 'bg-primary-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Pending Acknowledgement ({summary.pendingAcknowledgementCount})
          </button>
        )}
      </div>

      {activeBucket === 'receipts' && (
        <div className="space-y-3">
          {receipts.length === 0 ? (
            <p className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
              No recipients have opened this announcement yet.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3.5 py-2.5 font-semibold">Recipient</th>
                    <th className="px-3.5 py-2.5 font-semibold">Role</th>
                    <th className="px-3.5 py-2.5 font-semibold">Status</th>
                    <th className="px-3.5 py-2.5 font-semibold">Read At</th>
                    <th className="px-3.5 py-2.5 font-semibold">Acknowledged At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {receipts.map((r) => (
                    <tr key={r.id}>
                      <td className="px-3.5 py-2 font-medium text-slate-900">
                        {r.user?.fullName || r.userId}
                      </td>
                      <td className="px-3.5 py-2 text-slate-600">{r.user?.role || '—'}</td>
                      <td className="px-3.5 py-2">
                        <ReadReceiptIndicator
                          receipt={{ status: r.status, readAt: r.readAt, acknowledgedAt: r.acknowledgedAt }}
                          requiresAcknowledgement={data.requiresAcknowledgement}
                          compact
                        />
                      </td>
                      <td className="px-3.5 py-2 text-slate-600">{formatDateTimeShort(r.readAt)}</td>
                      <td className="px-3.5 py-2 text-slate-600">{formatDateTimeShort(r.acknowledgedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>
                Page {pagination.page} of {totalPages}
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  <ChevronLeft className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                  Previous
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                  <ChevronRight className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {activeBucket === 'unread' && (
        <RecipientList
          users={unreadRecipients}
          emptyText="All expected recipients have read this announcement."
          totalCount={summary.unreadCount}
        />
      )}

      {activeBucket === 'pending_ack' && (
        <RecipientList
          users={pendingAcknowledgementRecipients}
          emptyText="All expected recipients have acknowledged this announcement."
          totalCount={summary.pendingAcknowledgementCount}
        />
      )}
    </div>
  );
};

const RecipientList = ({ users = [], emptyText, totalCount = 0 }) => {
  if (!users.length) {
    return (
      <p className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
        {emptyText}
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {totalCount > users.length && (
        <p className="text-xs text-slate-500">Showing first {users.length} of {totalCount} recipients.</p>
      )}
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {users.map((u) => (
          <li key={u.id} className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
            <span className="font-medium text-slate-800">{u.fullName}</span>
            <span className="rounded bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 border border-slate-200">
              {u.role}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};

export default AnnouncementAnalyticsPanel;
