// client/src/pages/assignments/AssignmentsPage.jsx
// /dashboard/assignments — Role-aware Assignment Management & Student Submission Workspace (Module 24).

import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardList } from 'lucide-react';
import { DashboardLayout } from '../../layouts';
import { useAuth } from '../../context/AuthContext';
import { Button, PageTitle } from '../../components/ui';
import { EmptyState, Skeleton, StatCard } from '../../components/data-display';
import { Alert } from '../../components/feedback';
import { Input, Select } from '../../components/forms';
import { AssignmentCard, AssignmentDetailPanel } from '../../components/assignments';
import {
  describeError,
  getAssignmentMeta,
  getStudentAssignments,
  listAssignments,
} from '../../services/assignmentService';
import { ASSIGNMENT_TYPE_LABELS } from '../../utils/assignmentPresentation';

const DEFAULT_FILTERS = {
  search: '',
  subjectId: '',
  assignmentType: '',
  studentStatus: '',
  page: 1,
  limit: 12,
};

export const AssignmentsPage = () => {
  const { user } = useAuth();
  const role = user?.role || 'student';

  const [meta, setMeta] = useState({ subjects: [], courses: [], batches: [] });
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [dataset, setDataset] = useState({
    assignments: [],
    summary: null,
    pagination: { page: 1, pages: 1, total: 0 },
  });
  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState(null);
  const [selectedId, setSelectedId] = useState(null);

  const loadMeta = useCallback(async () => {
    try {
      const m = await getAssignmentMeta();
      setMeta(m || {});
    } catch {
      // Non-fatal metadata fallback
    }
  }, []);

  const loadAssignments = useCallback(async () => {
    setLoading(true);
    setErrorState(null);
    try {
      const data =
        role === 'student'
          ? await getStudentAssignments(filters)
          : await listAssignments({
              search: filters.search,
              subjectId: filters.subjectId,
              assignmentType: filters.assignmentType,
              page: filters.page,
              limit: filters.limit,
            });
      setDataset({
        assignments: data?.assignments || [],
        summary: data?.summary || null,
        pagination: data?.pagination || { page: 1, pages: 1, total: 0 },
      });
    } catch (err) {
      setErrorState(describeError(err, 'Unable to load assignments right now.'));
    } finally {
      setLoading(false);
    }
  }, [role, filters]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    loadAssignments();
  }, [loadAssignments]);

  const updateFilter = (key, val) => {
    setFilters((prev) => ({ ...prev, [key]: val, page: 1 }));
  };

  const summary = dataset.summary;

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <PageTitle
            title="Assignments & Homework"
            subtitle={
              role === 'student'
                ? 'Track upcoming deadlines, submit work securely, and inspect evaluated marks.'
                : 'Manage coursework, deadlines, and student submissions across batches.'
            }
          />
        </div>

        {role === 'student' && summary ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <StatCard title="Assigned" value={summary.total ?? 0} />
            <StatCard title="Pending" value={summary.pending ?? 0} />
            <StatCard title="Overdue" value={summary.overdue ?? 0} />
            <StatCard title="Submitted" value={summary.submitted ?? 0} />
            <StatCard title="Needs Revision" value={summary.resubmissionRequested ?? 0} />
            <StatCard title="Evaluated" value={summary.evaluated ?? 0} />
          </div>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-xl border border-slate-200 bg-white p-4">
          <Input
            label="Search"
            placeholder="Title, chapter, or topic..."
            value={filters.search}
            onChange={(e) => updateFilter('search', e.target.value)}
          />
          <Select
            label="Subject"
            value={filters.subjectId}
            onChange={(e) => updateFilter('subjectId', e.target.value)}
          >
            <option value="">All Subjects</option>
            {(meta.subjects || []).map((s) => (
              <option key={s._id} value={s._id}>
                {s.name}
              </option>
            ))}
          </Select>
          <Select
            label="Type"
            value={filters.assignmentType}
            onChange={(e) => updateFilter('assignmentType', e.target.value)}
          >
            <option value="">All Types</option>
            {Object.entries(ASSIGNMENT_TYPE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </Select>
          {role === 'student' ? (
            <Select
              label="Status"
              value={filters.studentStatus}
              onChange={(e) => updateFilter('studentStatus', e.target.value)}
            >
              <option value="">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="overdue">Overdue</option>
              <option value="submitted">Submitted</option>
              <option value="resubmission_requested">Revision Requested</option>
              <option value="evaluated">Evaluated</option>
            </Select>
          ) : null}
        </div>

        {errorState ? <Alert variant="error">{errorState.message}</Alert> : null}

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-52 w-full rounded-xl" />
            ))}
          </div>
        ) : dataset.assignments.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title="No assignments found"
            description="No published assignments match your current filters."
          />
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {dataset.assignments.map((asg) => (
                <AssignmentCard
                  key={asg._id}
                  assignment={asg}
                  roleMode={role === 'student' ? 'student' : 'staff'}
                  onOpen={(a) => setSelectedId(a._id)}
                />
              ))}
            </div>

            {dataset.pagination.pages > 1 ? (
              <div className="flex items-center justify-between pt-2">
                <span className="text-xs text-slate-600">
                  Page {dataset.pagination.page} of {dataset.pagination.pages} ({dataset.pagination.total} total)
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={filters.page <= 1}
                    onClick={() => setFilters((p) => ({ ...p, page: p.page - 1 }))}
                  >
                    Previous
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={filters.page >= dataset.pagination.pages}
                    onClick={() => setFilters((p) => ({ ...p, page: p.page + 1 }))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </div>

      <AssignmentDetailPanel
        assignmentId={selectedId}
        isOpen={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        role={role}
        onUpdated={loadAssignments}
      />
    </DashboardLayout>
  );
};

export default AssignmentsPage;
