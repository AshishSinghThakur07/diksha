// client/src/components/assignments/ParentAssignmentsView.jsx
import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardList } from 'lucide-react';
import { Button, Card } from '../ui';
import { EmptyState, Skeleton, StatCard } from '../data-display';
import { Alert } from '../feedback';
import { Select } from '../forms';
import { describeError, getParentStudentAssignments } from '../../services/assignmentService';
import {
  assignmentTypeLabel,
  formatDueDateLabel,
  formatMarksDisplay,
  studentStatusMeta,
} from '../../utils/assignmentPresentation';

export const ParentAssignmentsView = ({ onOpenAssignment }) => {
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [studentStatusFilter, setStudentStatusFilter] = useState('');
  const [data, setData] = useState({ children: [], assignments: [], summary: null, pagination: { page: 1, pages: 1, total: 0 } });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getParentStudentAssignments({
        studentId: selectedStudentId,
        studentStatus: studentStatusFilter,
        page,
        limit: 12,
      });
      setData({
        children: res?.children || [],
        assignments: res?.assignments || [],
        summary: res?.summary || null,
        pagination: res?.pagination || { page: 1, pages: 1, total: 0 },
      });
    } catch (err) {
      setError(describeError(err, 'Unable to load ward assignments.'));
    } finally {
      setLoading(false);
    }
  }, [selectedStudentId, studentStatusFilter, page]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  return (
    <div className="space-y-5">
      {data.children.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={selectedStudentId === '' ? 'primary' : 'secondary'}
            onClick={() => {
              setSelectedStudentId('');
              setPage(1);
            }}
          >
            All Linked Children
          </Button>
          {data.children.map((child) => (
            <Button
              key={child._id}
              size="sm"
              variant={selectedStudentId === child._id ? 'primary' : 'secondary'}
              onClick={() => {
                setSelectedStudentId(child._id);
                setPage(1);
              }}
            >
              {child.fullName}
            </Button>
          ))}
        </div>
      ) : null}

      {data.summary ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <StatCard title="Assigned" value={data.summary.total ?? 0} />
          <StatCard title="Pending" value={data.summary.pending ?? 0} />
          <StatCard title="Overdue" value={data.summary.overdue ?? 0} />
          <StatCard title="Submitted" value={data.summary.submitted ?? 0} />
          <StatCard title="Needs Revision" value={data.summary.resubmissionRequested ?? 0} />
          <StatCard title="Evaluated" value={data.summary.evaluated ?? 0} />
        </div>
      ) : null}

      <div className="max-w-xs">
        <Select
          label="Filter Status"
          value={studentStatusFilter}
          onChange={(e) => {
            setStudentStatusFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="overdue">Overdue</option>
          <option value="submitted">Submitted</option>
          <option value="resubmission_requested">Revision Requested</option>
          <option value="evaluated">Evaluated</option>
        </Select>
      </div>

      {error ? <Alert variant="error">{error.message}</Alert> : null}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-44 w-full rounded-xl" />
          ))}
        </div>
      ) : data.assignments.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No assignments found"
          description="No assignments are currently assigned to your linked student(s)."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {data.assignments.map((asg) => (
            <Card key={asg._id} className="p-4 border border-slate-200 flex flex-col justify-between space-y-3">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">
                    {assignmentTypeLabel(asg.assignmentType)}
                  </span>
                  <span className="text-slate-500">Due: {formatDueDateLabel(asg.dueAt)}</span>
                </div>
                <h3 className="text-base font-semibold text-slate-900">{asg.title}</h3>
                {asg.subject?.name ? <div className="text-xs font-medium text-indigo-700">{asg.subject.name}</div> : null}

                <div className="space-y-1.5">
                  {(asg.childSubmissions || []).map((cs) => {
                    const badge = studentStatusMeta(cs.studentStatus);
                    return (
                      <div key={cs.student._id} className="rounded-lg bg-slate-50 p-2 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-800">{cs.student.fullName}</span>
                          <span className={`inline-flex rounded-full border px-2 py-0.5 font-medium ${badge.tone}`}>
                            {badge.label}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-slate-600">
                          <span>Marks: {formatMarksDisplay(cs.submission, asg.maximumMarks)}</span>
                          {cs.submission?.isLate ? <span className="text-amber-700">Late</span> : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 flex justify-end">
                <Button size="sm" variant="secondary" onClick={() => onOpenAssignment?.(asg)}>
                  Inspect Details & Feedback
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};
