// client/src/pages/assignments/AssignmentsPage.jsx
// /dashboard/assignments — Role-aware Assignment Management, Student Submission,
// Teacher Evaluation & Parent Monitoring Workspace (Module 24).

import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardList, Plus } from 'lucide-react';
import { DashboardLayout } from '../../layouts';
import { useAuth } from '../../context/AuthContext';
import { Button, PageTitle } from '../../components/ui';
import { EmptyState, Skeleton, StatCard } from '../../components/data-display';
import { Alert, ConfirmationDialog, useToast } from '../../components/feedback';
import { Input, Select } from '../../components/forms';
import {
  AssignmentCard,
  AssignmentDetailPanel,
  AssignmentFormModal,
  ParentAssignmentsView,
  TeacherSubmissionsPanel,
} from '../../components/assignments';
import {
  archiveAssignment,
  closeAssignment,
  deleteAssignment,
  describeError,
  getAssignmentMeta,
  getStudentAssignments,
  listAssignments,
  publishAssignment,
} from '../../services/assignmentService';
import { ASSIGNMENT_TYPE_LABELS } from '../../utils/assignmentPresentation';

const DEFAULT_FILTERS = {
  search: '',
  subjectId: '',
  batchId: '',
  assignmentType: '',
  status: '',
  studentStatus: '',
  page: 1,
  limit: 12,
};

export const AssignmentsPage = () => {
  const { user } = useAuth();
  const { addToast } = useToast();
  const role = user?.role || 'student';
  const isStaff = ['owner', 'admin', 'teacher'].includes(role);
  const isParent = role === 'parent';

  const [meta, setMeta] = useState({ subjects: [], courses: [], batches: [], branches: [], sessions: [] });
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [dataset, setDataset] = useState({
    assignments: [],
    summary: null,
    pagination: { page: 1, pages: 1, total: 0 },
  });
  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState(null);

  const [selectedId, setSelectedId] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState(null);
  const [reviewAssignment, setReviewAssignment] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);

  const loadMeta = useCallback(async () => {
    try {
      const m = await getAssignmentMeta();
      setMeta(m || {});
    } catch {
      // Non-fatal metadata fallback
    }
  }, []);

  const loadAssignments = useCallback(async () => {
    if (isParent) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorState(null);
    try {
      const data =
        role === 'student'
          ? await getStudentAssignments(filters)
          : await listAssignments({
              search: filters.search,
              subjectId: filters.subjectId,
              batchId: filters.batchId,
              assignmentType: filters.assignmentType,
              status: filters.status,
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
  }, [role, isParent, filters]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    loadAssignments();
  }, [loadAssignments]);

  const updateFilter = (key, val) => {
    setFilters((prev) => ({ ...prev, [key]: val, page: 1 }));
  };

  const handleLifecycleAction = async (asg, actionFn, successMsg) => {
    setBusyId(asg._id);
    try {
      await actionFn(asg._id);
      addToast(successMsg, 'success');
      await loadAssignments();
    } catch (err) {
      addToast(describeError(err, 'Action could not be completed.').message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setBusyId(confirmDelete._id);
    try {
      await deleteAssignment(confirmDelete._id);
      addToast('Assignment removed.', 'success');
      setConfirmDelete(null);
      await loadAssignments();
    } catch (err) {
      addToast(describeError(err, 'Unable to delete assignment.').message, 'error');
    } finally {
      setBusyId(null);
    }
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
                ? 'Track deadlines, submit work securely, and inspect evaluated marks.'
                : isParent
                  ? 'Monitor assigned homework, submission status, and published grades for your linked children.'
                  : 'Create assignments, collect submissions, and publish marks & feedback across batches.'
            }
          />
          {isStaff ? (
            <Button
              variant="primary"
              onClick={() => {
                setEditingAssignment(null);
                setFormOpen(true);
              }}
            >
              <Plus className="h-4 w-4 mr-1.5" /> New Assignment
            </Button>
          ) : null}
        </div>

        {isParent ? (
          <ParentAssignmentsView onOpenAssignment={(asg) => setSelectedId(asg._id)} />
        ) : (
          <>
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
              ) : (
                <Select
                  label="Status"
                  value={filters.status}
                  onChange={(e) => updateFilter('status', e.target.value)}
                >
                  <option value="">All Statuses</option>
                  <option value="draft">Draft</option>
                  <option value="scheduled">Scheduled</option>
                  <option value="published">Published</option>
                  <option value="closed">Closed</option>
                  <option value="archived">Archived</option>
                </Select>
              )}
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
                description="No assignments match your current filters."
              />
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {dataset.assignments.map((asg) => (
                    <AssignmentCard
                      key={asg._id}
                      assignment={asg}
                      roleMode={isStaff ? 'staff' : 'student'}
                      busyId={busyId}
                      onOpen={(a) => (isStaff ? setReviewAssignment(a) : setSelectedId(a._id))}
                      onEdit={(a) => {
                        setEditingAssignment(a);
                        setFormOpen(true);
                      }}
                      onPublish={(a) => handleLifecycleAction(a, publishAssignment, 'Assignment published.')}
                      onClose={(a) => handleLifecycleAction(a, closeAssignment, 'Assignment closed.')}
                      onArchive={(a) => handleLifecycleAction(a, archiveAssignment, 'Assignment archived.')}
                      onDelete={(a) => setConfirmDelete(a)}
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
          </>
        )}
      </div>

      <AssignmentDetailPanel
        assignmentId={selectedId}
        isOpen={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        role={role}
        onUpdated={loadAssignments}
      />

      {isStaff ? (
        <>
          <AssignmentFormModal
            isOpen={formOpen}
            onClose={() => {
              setFormOpen(false);
              setEditingAssignment(null);
            }}
            editing={editingAssignment}
            meta={meta}
            onSaved={() => {
              addToast(editingAssignment ? 'Assignment updated.' : 'Assignment created.', 'success');
              loadAssignments();
            }}
          />

          <TeacherSubmissionsPanel
            assignment={reviewAssignment}
            isOpen={Boolean(reviewAssignment)}
            onClose={() => setReviewAssignment(null)}
            onEvaluated={loadAssignments}
          />

          <ConfirmationDialog
            isOpen={Boolean(confirmDelete)}
            onClose={() => setConfirmDelete(null)}
            onConfirm={handleConfirmDelete}
            title="Delete assignment?"
            message={`"${confirmDelete?.title || ''}" will be removed from active assignments.`}
            confirmText="Delete"
            isDangerous
            isLoading={Boolean(confirmDelete && busyId === confirmDelete._id)}
          />
        </>
      ) : null}
    </DashboardLayout>
  );
};

export default AssignmentsPage;
