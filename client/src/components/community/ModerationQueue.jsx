// client/src/components/community/ModerationQueue.jsx
import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, History, RefreshCw, Shield, Trash2 } from 'lucide-react';
import { Button, Card } from '../ui';
import { Select } from '../forms';
import { Alert } from '../feedback';
import { formatAuthorRoleLabel, formatDateTimeShort } from '../../utils/communityPresentation';
import { describeError, listModerationQueue, reviewReport } from '../../services/communityService';

export const ModerationQueue = ({
  communityId,
  onContentModerated,
}) => {
  const [statusFilter, setStatusFilter] = useState('pending');
  const [data, setData] = useState({ pendingCount: 0, reports: [], logs: [], pagination: { page: 1, pages: 1 } });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [notesById, setNotesById] = useState({});
  const [busyReportId, setBusyReportId] = useState(null);
  const [actionError, setActionError] = useState('');

  const loadQueue = useCallback(async () => {
    if (!communityId) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await listModerationQueue(communityId, {
        ...(statusFilter ? { status: statusFilter } : {}),
        limit: 25,
      });
      setData(res);
    } catch (err) {
      setErrorMsg(describeError(err).message);
    } finally {
      setLoading(false);
    }
  }, [communityId, statusFilter]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  const handleReview = async (reportId, action) => {
    setBusyReportId(reportId);
    setActionError('');
    try {
      await reviewReport(communityId, reportId, {
        action,
        resolutionNote: (notesById[reportId] || '').trim(),
      });
      await loadQueue();
      onContentModerated?.();
    } catch (err) {
      setActionError(describeError(err).message);
    } finally {
      setBusyReportId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="w-56">
          <Select
            label="Filter Reports"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: 'pending', label: `Pending Review (${data.pendingCount ?? 0})` },
              { value: '', label: 'All Reports' },
              { value: 'content_removed', label: 'Content Removed' },
              { value: 'author_warned', label: 'Author Warned' },
              { value: 'dismissed', label: 'Dismissed' },
            ]}
          />
        </div>

        <Button type="button" size="sm" variant="secondary" disabled={loading} onClick={loadQueue}>
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Queue
        </Button>
      </div>

      {errorMsg && (
        <Alert variant="error" title="Could not load moderation queue">
          <div className="flex items-center justify-between gap-2">
            <span>{errorMsg}</span>
            <Button type="button" size="sm" variant="secondary" onClick={loadQueue}>
              Retry
            </Button>
          </div>
        </Alert>
      )}

      {actionError && (
        <Alert variant="error" title="Moderation action failed" onClose={() => setActionError('')}>
          {actionError}
        </Alert>
      )}

      {loading && !data.reports.length ? (
        <div className="space-y-3 animate-pulse">
          <div className="h-28 rounded-lg bg-slate-100" />
          <div className="h-28 rounded-lg bg-slate-100" />
        </div>
      ) : data.reports.length === 0 ? (
        <Card>
          <Card.Body className="py-8 text-center text-sm text-slate-500">
            No reports match the current filter.
          </Card.Body>
        </Card>
      ) : (
        <div className="space-y-3">
          {data.reports.map((rep) => (
            <Card key={rep.id}>
              <Card.Body className="space-y-3 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 font-semibold text-rose-700 capitalize">
                      {rep.reason.replace(/_/g, ' ')}
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700 uppercase">
                      {rep.targetType}
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700 uppercase">
                      {rep.status}
                    </span>
                  </div>
                  <span className="text-slate-500">{formatDateTimeShort(rep.createdAt)}</span>
                </div>

                {rep.targetSnippet && (
                  <p className="rounded-md border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-700">
                    &ldquo;{rep.targetSnippet}&rdquo;
                  </p>
                )}

                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                  <span>
                    Author: <strong>{rep.targetAuthor?.fullName}</strong> ({formatAuthorRoleLabel(rep.targetAuthor?.role)})
                  </span>
                  <span>
                    Reported by: <strong>{rep.reporter?.fullName}</strong>
                  </span>
                  {rep.description && <span>Note: {rep.description}</span>}
                </div>

                {rep.status === 'pending' ? (
                  <div className="space-y-2 border-t border-slate-100 pt-2.5">
                    <input
                      type="text"
                      value={notesById[rep.id] || ''}
                      onChange={(e) => setNotesById((p) => ({ ...p, [rep.id]: e.target.value }))}
                      placeholder="Optional moderation resolution note or warning message..."
                      className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs focus:border-primary-500 focus:outline-none"
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={busyReportId === rep.id}
                        onClick={() => handleReview(rep.id, 'dismiss')}
                      >
                        <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                        Dismiss
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={busyReportId === rep.id}
                        onClick={() => handleReview(rep.id, 'warn_author')}
                      >
                        <AlertTriangle className="mr-1 h-3.5 w-3.5" />
                        Warn Author
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        className="bg-rose-600 hover:bg-rose-700"
                        disabled={busyReportId === rep.id}
                        onClick={() => handleReview(rep.id, 'remove_content')}
                      >
                        <Trash2 className="mr-1 h-3.5 w-3.5" />
                        Remove Content
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        className="bg-rose-700 hover:bg-rose-800"
                        disabled={busyReportId === rep.id}
                        onClick={() => handleReview(rep.id, 'remove_and_warn')}
                      >
                        <Shield className="mr-1 h-3.5 w-3.5" />
                        Remove &amp; Warn
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    Reviewed {formatDateTimeShort(rep.reviewedAt)}
                    {rep.resolutionNote ? ` · Note: ${rep.resolutionNote}` : ''}
                  </p>
                )}
              </Card.Body>
            </Card>
          ))}
        </div>
      )}

      {data.logs?.length > 0 && (
        <Card>
          <Card.Header>
            <h4 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <History className="h-4 w-4 text-slate-500" />
              Recent Moderation &amp; Governance Log
            </h4>
          </Card.Header>
          <Card.Body>
            <ul className="space-y-2 text-xs text-slate-600">
              {data.logs.map((log) => (
                <li key={log.id} className="flex flex-wrap justify-between gap-2 border-b border-slate-100 pb-1.5 last:border-b-0">
                  <span>
                    <strong className="text-slate-900">{log.action}</strong> by {log.moderator?.fullName || 'Moderator'}
                    {log.targetUser ? ` · Member: ${log.targetUser.fullName}` : ''}
                    {log.reason ? ` · "${log.reason}"` : ''}
                  </span>
                  <span className="text-slate-400">{formatDateTimeShort(log.createdAt)}</span>
                </li>
              ))}
            </ul>
          </Card.Body>
        </Card>
      )}
    </div>
  );
};

export default ModerationQueue;
