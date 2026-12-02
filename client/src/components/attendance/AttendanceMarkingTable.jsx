// client/src/components/attendance/AttendanceMarkingTable.jsx
import React, { useEffect, useMemo, useState } from 'react';
import { Button, Card } from '../ui';
import { Input, SearchInput } from '../forms';
import { EmptyState } from '../data-display';
import { Alert, ConfirmationDialog } from '../feedback';
import AttendanceStatusBadge from './AttendanceStatusBadge';
import { formatAttendancePercentage } from '../../services/attendanceService';

const MARK_OPTIONS = [
  { value: 'present', label: 'Present', activeCls: 'bg-emerald-600 text-white border-emerald-600' },
  { value: 'absent',  label: 'Absent',  activeCls: 'bg-rose-600 text-white border-rose-600' },
  { value: 'late',    label: 'Late',    activeCls: 'bg-amber-500 text-white border-amber-500' },
  { value: 'leave',   label: 'Leave',   activeCls: 'bg-sky-600 text-white border-sky-600' },
  { value: 'unmarked', label: 'Clear',  activeCls: 'bg-slate-600 text-white border-slate-600' },
];

export const AttendanceMarkingTable = ({
  session,
  auditEvents = [],
  saving = false,
  onSaveBulk,
  onToggleFinalize,
  onDeleteSession,
  canDelete = false,
  canMarkAllAbsent = true,
}) => {
  const [draftRecords, setDraftRecords] = useState([]);
  const [search, setSearch] = useState('');
  const [reason, setReason] = useState('');
  const [bulkConfirm, setBulkConfirm] = useState(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  useEffect(() => {
    setDraftRecords(
      (session?.records || []).map((r) => ({
        studentId: r.studentId,
        student: r.student,
        status: r.status || 'unmarked',
        remarks: r.remarks || '',
      }))
    );
    setReason('');
    setSearch('');
  }, [session]);

  const initialByStudent = useMemo(
    () => new Map((session?.records || []).map((r) => [r.studentId, { status: r.status, remarks: r.remarks || '' }])),
    [session]
  );

  const dirtyCount = useMemo(() => {
    let count = 0;
    for (const r of draftRecords) {
      const orig = initialByStudent.get(r.studentId);
      if (!orig || orig.status !== r.status || orig.remarks !== r.remarks) count += 1;
    }
    return count;
  }, [draftRecords, initialByStudent]);

  const liveSummary = useMemo(() => {
    let presentCount = 0;
    let absentCount = 0;
    let lateCount = 0;
    let leaveCount = 0;
    let unmarkedCount = 0;
    for (const r of draftRecords) {
      if (r.status === 'present') presentCount += 1;
      else if (r.status === 'absent') absentCount += 1;
      else if (r.status === 'late') lateCount += 1;
      else if (r.status === 'leave') leaveCount += 1;
      else unmarkedCount += 1;
    }
    const markedCount = presentCount + absentCount + lateCount + leaveCount;
    const lateCounts = session?.lateCountsAsPresent !== false;
    const attendedCount = presentCount + (lateCounts ? lateCount : 0);
    const pct = markedCount > 0 ? Math.round((attendedCount / markedCount) * 10000) / 100 : null;
    return {
      total: draftRecords.length,
      markedCount,
      unmarkedCount,
      presentCount,
      absentCount,
      lateCount,
      leaveCount,
      percentage: pct,
    };
  }, [draftRecords, session?.lateCountsAsPresent]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return draftRecords;
    return draftRecords.filter((r) => {
      const name = (r.student?.fullName || '').toLowerCase();
      const adm = (r.student?.admissionNumber || '').toLowerCase();
      return name.includes(q) || adm.includes(q);
    });
  }, [draftRecords, search]);

  if (!session) return null;

  const setStudentField = (studentId, patch) => {
    setDraftRecords((prev) =>
      prev.map((row) => (row.studentId === studentId ? { ...row, ...patch } : row))
    );
  };

  const applyBulkStatus = (nextStatus) => {
    const hasAlreadyMarked = draftRecords.some((r) => r.status !== 'unmarked' && r.status !== nextStatus);
    if (nextStatus === 'absent' || hasAlreadyMarked) {
      setBulkConfirm(nextStatus);
      return;
    }
    setDraftRecords((prev) => prev.map((r) => ({ ...r, status: nextStatus })));
  };

  const confirmBulkApply = () => {
    if (!bulkConfirm) return;
    setDraftRecords((prev) => prev.map((r) => ({ ...r, status: bulkConfirm })));
    setBulkConfirm(null);
  };

  const resetUnsaved = () => {
    setDraftRecords(
      (session?.records || []).map((r) => ({
        studentId: r.studentId,
        student: r.student,
        status: r.status || 'unmarked',
        remarks: r.remarks || '',
      }))
    );
    setReason('');
  };

  const submitChanges = (finalizeAfterSave = false) => {
    onSaveBulk({
      records: draftRecords.map((r) => ({
        studentId: r.studentId,
        status: r.status,
        remarks: r.remarks,
      })),
      sessionStatus: finalizeAfterSave ? 'finalized' : undefined,
      reason: reason.trim() || undefined,
      expectedUpdatedAt: session.updatedAt,
    });
  };

  const isFinalized = session.sessionStatus === 'finalized';

  return (
    <div className="space-y-4">
      <Card>
        <Card.Header className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-semibold text-slate-900">
                {session.batch?.name || 'Batch'} ({session.batch?.batchCode || '—'})
              </h3>
              <AttendanceStatusBadge status={session.sessionStatus} />
              <span className="text-xs font-mono text-slate-500">{session.dateKey}</span>
            </div>
            <p className="text-xs text-slate-500">
              {session.subject ? `Subject: ${session.subject.name} · ` : ''}
              {session.teacher ? `Teacher: ${session.teacher.fullName} · ` : ''}
              {session.academicSession ? `Cycle: ${session.academicSession.name} · ` : ''}
              {session.timetableEntry ? `Slot: ${session.timetableEntry.startTime}–${session.timetableEntry.endTime} · ` : 'Daily Session · '}
              Late policy: {session.lateCountsAsPresent ? 'Late counts toward attendance' : 'Only Present counts as attended'}
            </p>
            <p className="text-[11px] text-slate-500">
              {session.markedByUser ? `Marked by ${session.markedByUser.fullName}` : 'Not marked yet'}
              {session.markedAt ? ` (${new Date(session.markedAt).toLocaleString()})` : ''}
              {session.updatedByUser ? ` · Last updated by ${session.updatedByUser.fullName}` : ''}
              {session.updatedAt ? ` (${new Date(session.updatedAt).toLocaleString()})` : ''}
              {session.finalizedByUser ? ` · Finalized by ${session.finalizedByUser.fullName}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onToggleFinalize && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={saving}
                onClick={() => onToggleFinalize(isFinalized ? 'marked' : 'finalized')}
              >
                {isFinalized ? 'Reopen Session' : 'Finalize Session'}
              </Button>
            )}
            {canDelete && onDeleteSession && (
              <Button
                type="button"
                size="sm"
                variant="danger"
                disabled={saving}
                onClick={() => setDeleteOpen(true)}
              >
                Delete Session
              </Button>
            )}
          </div>
        </Card.Header>

        <Card.Body className="space-y-4">
          {isFinalized && (
            <Alert variant="warning" title="Session Finalized">
              This attendance session is finalized. Any corrections remain tracked in the audit trail below.
            </Alert>
          )}

          {/* Live counts bar */}
          <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-center sm:grid-cols-4 lg:grid-cols-7">
            <div>
              <p className="text-[11px] uppercase text-slate-500 font-semibold">Students</p>
              <p className="text-base font-bold text-slate-900">{liveSummary.total}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase text-emerald-700 font-semibold">Present</p>
              <p className="text-base font-bold text-emerald-700">{liveSummary.presentCount}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase text-rose-700 font-semibold">Absent</p>
              <p className="text-base font-bold text-rose-700">{liveSummary.absentCount}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase text-amber-700 font-semibold">Late</p>
              <p className="text-base font-bold text-amber-700">{liveSummary.lateCount}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase text-sky-700 font-semibold">Leave</p>
              <p className="text-base font-bold text-sky-700">{liveSummary.leaveCount}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase text-slate-600 font-semibold">Unmarked</p>
              <p className="text-base font-bold text-slate-700">{liveSummary.unmarkedCount}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase text-slate-500 font-semibold">Rate</p>
              <p className="text-base font-bold text-primary-700">
                {formatAttendancePercentage(liveSummary.percentage)}
              </p>
            </div>
          </div>

          {/* Bulk marking controls + search */}
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="w-full md:max-w-xs">
              <SearchInput
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onClear={() => setSearch('')}
                placeholder="Filter student name or ID..."
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" variant="secondary" disabled={saving || draftRecords.length === 0} onClick={() => applyBulkStatus('present')}>
                Mark All Present
              </Button>
              {canMarkAllAbsent && (
                <Button type="button" size="sm" variant="secondary" disabled={saving || draftRecords.length === 0} onClick={() => applyBulkStatus('absent')}>
                  Mark All Absent
                </Button>
              )}
              <Button type="button" size="sm" variant="secondary" disabled={saving || dirtyCount === 0} onClick={resetUnsaved}>
                Reset Changes
              </Button>
            </div>
          </div>

          {/* Roster Table */}
          {draftRecords.length === 0 ? (
            <EmptyState
              headingLevel={4}
              title="No enrolled students in this batch"
              description="Enroll students into the batch first before marking attendance."
            />
          ) : (
            <div className="custom-scrollbar overflow-x-auto overscroll-x-contain rounded-xl border border-line" tabIndex={0} role="region" aria-label="Attendance roster">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Status Selection</th>
                    <th className="px-4 py-3">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {filteredRecords.map((row) => {
                    const orig = initialByStudent.get(row.studentId);
                    const isDirty = !orig || orig.status !== row.status || orig.remarks !== row.remarks;
                    return (
                      <tr key={row.studentId} className={isDirty ? 'bg-amber-50/40' : ''}>
                        <td className="px-4 py-3 align-middle">
                          <p className="font-medium text-slate-900">{row.student?.fullName || row.studentId}</p>
                          <p className="font-mono text-xs text-slate-500">{row.student?.admissionNumber || ''}</p>
                          {(() => {
                            const origRec = (session?.records || []).find((r) => r.studentId === row.studentId);
                            if (!origRec?.updatedAt && !origRec?.markedAt) return null;
                            const actor = origRec.updatedByUser?.fullName || origRec.markedByUser?.fullName || '';
                            const ts = origRec.updatedAt || origRec.markedAt;
                            return (
                              <p className="text-[10px] text-slate-400">
                                {actor ? `${actor} · ` : ''}{new Date(ts).toLocaleString()}
                              </p>
                            );
                          })()}
                        </td>
                        <td className="px-4 py-3 align-middle">
                          <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Status for ${row.student?.fullName || 'student'}`}>
                            {MARK_OPTIONS.map((opt) => {
                              const active = row.status === opt.value;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  disabled={saving}
                                  aria-pressed={active}
                                  onClick={() => setStudentField(row.studentId, { status: opt.value })}
                                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors focus-ring ${
                                    active
                                      ? `${opt.activeCls} border-slate-400 font-semibold`
                                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                  }`}
                                >
                                  {active && <span aria-hidden="true">✓</span>}{opt.label}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                        <td className="px-4 py-3 align-middle min-w-[200px]">
                          <Input
                            aria-label={`Remarks for ${row.student?.fullName || 'student'}`}
                            value={row.remarks}
                            disabled={saving}
                            placeholder="Optional note..."
                            onChange={(e) => setStudentField(row.studentId, { remarks: e.target.value })}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Save bar */}
          {draftRecords.length > 0 && (
            <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="w-full sm:max-w-md">
                <Input
                  label="Update Note / Audit Reason (optional)"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g., Initial morning roll call or excused late correction"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {dirtyCount > 0 && (
                  <span className="text-xs font-semibold text-amber-700">{dirtyCount} unsaved change(s)</span>
                )}
                <Button type="button" variant="secondary" disabled={saving || dirtyCount === 0} onClick={() => submitChanges(false)}>
                  {saving ? 'Saving...' : 'Save Attendance'}
                </Button>
                {!isFinalized && (
                  <Button type="button" variant="primary" disabled={saving} onClick={() => submitChanges(true)}>
                    {saving ? 'Saving...' : 'Save & Finalize'}
                  </Button>
                )}
              </div>
            </div>
          )}
        </Card.Body>
      </Card>

      {/* Immutable Audit Trail */}
      {auditEvents.length > 0 && (
        <Card>
          <Card.Header>
            <h4 className="text-sm font-semibold text-slate-900">Session Audit Trail</h4>
          </Card.Header>
          <Card.Body className="space-y-2 text-xs text-slate-600">
            {auditEvents.map((ev) => (
              <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2 last:border-0 last:pb-0">
                <div>
                  <span className="font-semibold text-slate-800">{ev.type}</span>
                  <span className="text-slate-500"> · {ev.actor?.fullName ? `${ev.actor.fullName} (${ev.actorRole})` : ev.actorRole}</span>
                  {ev.fromStatus || ev.toStatus ? (
                    <span className="text-slate-500"> · {ev.fromStatus || '—'} → {ev.toStatus || '—'}</span>
                  ) : null}
                  {ev.changedCount > 0 && <span className="text-slate-500"> · {ev.changedCount} record(s)</span>}
                  {ev.reason && <span className="text-slate-600"> — “{ev.reason}”</span>}
                </div>
                <span className="font-mono text-slate-400">
                  {ev.createdAt ? new Date(ev.createdAt).toLocaleString() : ''}
                </span>
              </div>
            ))}
          </Card.Body>
        </Card>
      )}

      <ConfirmationDialog
        isOpen={Boolean(bulkConfirm)}
        onClose={() => setBulkConfirm(null)}
        onConfirm={confirmBulkApply}
        title={bulkConfirm === 'absent' ? 'Confirm Mark All Absent' : 'Overwrite Existing Attendance?'}
        message={
          bulkConfirm === 'absent'
            ? 'This will mark every enrolled student in this session as Absent. Please confirm before proceeding.'
            : `Some students in this session are already marked. Replace every student's status with "${bulkConfirm}"?`
        }
        confirmText={`Mark All ${bulkConfirm}`}
        isDangerous={bulkConfirm === 'absent'}
      />

      <ConfirmationDialog
        isOpen={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => {
          setDeleteOpen(false);
          onDeleteSession?.(session.id);
        }}
        title="Delete Attendance Session"
        message="This archives the active session and excludes it from calculations while keeping the audit trail intact."
        confirmText="Delete Session"
        isDangerous
      />
    </div>
  );
};

export default AttendanceMarkingTable;
