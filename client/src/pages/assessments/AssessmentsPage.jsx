// client/src/pages/assessments/AssessmentsPage.jsx
// /dashboard/assessments — Role-Scoped Assessment Builder Dashboard & Catalog (Module 29).

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Calendar, CheckCircle2, ClipboardCheck, Eye, FileText, Layers, Play, Plus, RotateCcw } from 'lucide-react';
import { DashboardLayout } from '../../layouts';
import { Button, Card, PageTitle } from '../../components/ui';
import { Badge, StatCard } from '../../components/data-display';
import { SearchInput, Select } from '../../components/forms';
import { useAuth } from '../../context/AuthContext';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import {
  AssessmentBuilderModal,
  AssessmentDetailsModal,
  AssessmentPreviewModal,
} from '../../components/assessments';
import { getAssessmentMeta, getAssessmentSummary, listAssessments } from '../../services/assessmentService';
import { ASSESSMENT_STATUS_META, ASSESSMENT_TYPES, ASSESSMENT_TYPE_META } from '../../utils/assessmentPresentation';

const STAFF_ROLES = new Set(['owner', 'admin', 'teacher', 'institute_admin', 'branch_admin', 'tutor']);

const INITIAL_FILTERS = {
  assessmentType: '',
  status: '',
  subjectId: '',
  courseId: '',
  batchId: '',
};

export const AssessmentsPage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isStaff = STAFF_ROLES.has(user?.role);
  const isStudent = user?.role === 'student';

  const [searchText, setSearchText] = useState('');
  const debouncedSearch = useDebouncedValue(searchText, 300);
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [page, setPage] = useState(1);

  const [builderState, setBuilderState] = useState({ open: false, assessment: null });
  const [detailId, setDetailId] = useState(null);
  const [previewId, setPreviewId] = useState(null);

  const metaQuery = useQuery({
    queryKey: ['assessment-meta'],
    queryFn: getAssessmentMeta,
  });

  const summaryQuery = useQuery({
    queryKey: ['assessment-summary', filters.subjectId, filters.courseId],
    queryFn: () => getAssessmentSummary({ subjectId: filters.subjectId, courseId: filters.courseId }),
  });

  const effectiveParams = useMemo(
    () => ({
      ...filters,
      search: debouncedSearch,
      page,
      limit: 12,
    }),
    [filters, debouncedSearch, page]
  );

  const listQuery = useQuery({
    queryKey: ['assessments', effectiveParams],
    queryFn: () => listAssessments(effectiveParams),
  });

  const meta = metaQuery.data || {};
  const summary = summaryQuery.data || { total: 0, byStatus: {}, totalQuestionsConfigured: 0 };
  const items = listQuery.data?.items || [];
  const pagination = listQuery.data?.pagination || { page: 1, totalPages: 1, total: 0 };

  const handleFilterChange = (field, val) => {
    setPage(1);
    setFilters((prev) => ({ ...prev, [field]: val }));
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <PageTitle
            title="Assessments & Examinations"
            subtitle={
              isStaff
                ? 'Compose exams from Module 26–28 question banks, configure snapshots, schedules, and release policies.'
                : 'View published and upcoming assessments assigned to your batches.'
            }
          />
          {isStaff && (
            <Button type="button" onClick={() => setBuilderState({ open: true, assessment: null })}>
              <Plus className="w-4 h-4 mr-1.5" />
              Create Assessment
            </Button>
          )}
        </div>

        {/* Summary Dashboard */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Visible Assessments" value={summary.total || 0} icon={<ClipboardCheck className="w-5 h-5 text-primary-600" />} />
          <StatCard
            label="Active & Published"
            value={(summary.byStatus?.published || 0) + (summary.byStatus?.active || 0)}
            icon={<CheckCircle2 className="w-5 h-5 text-emerald-600" />}
          />
          <StatCard label="Scheduled / Draft" value={(summary.byStatus?.draft || 0) + (summary.byStatus?.scheduled || 0)} icon={<Calendar className="w-5 h-5 text-amber-600" />} />
          <StatCard label="Snapshot Questions Configured" value={summary.totalQuestionsConfigured || 0} icon={<Layers className="w-5 h-5 text-indigo-600" />} />
        </div>

        {/* Search & Filters */}
        <Card className="p-4 space-y-3">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="flex-1">
              <SearchInput
                placeholder="Search assessments by title, description or topic..."
                value={searchText}
                onChange={(e) => {
                  setPage(1);
                  setSearchText(e.target.value);
                }}
                onClear={() => setSearchText('')}
              />
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setSearchText('');
                setFilters(INITIAL_FILTERS);
                setPage(1);
              }}
            >
              <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
              Reset
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <Select label="Type" placeholder="" value={filters.assessmentType} onChange={(e) => handleFilterChange('assessmentType', e.target.value)}>
              <option value="">All Types</option>
              {ASSESSMENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {ASSESSMENT_TYPE_META[t]?.label || t}
                </option>
              ))}
            </Select>
            <Select label="Status" placeholder="" value={filters.status} onChange={(e) => handleFilterChange('status', e.target.value)}>
              <option value="">All Active</option>
              {Object.entries(ASSESSMENT_STATUS_META).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </Select>
            <Select label="Subject" placeholder="" value={filters.subjectId} onChange={(e) => handleFilterChange('subjectId', e.target.value)}>
              <option value="">All Subjects</option>
              {(meta.subjects || []).map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name}
                </option>
              ))}
            </Select>
            <Select label="Course" placeholder="" value={filters.courseId} onChange={(e) => handleFilterChange('courseId', e.target.value)}>
              <option value="">All Courses</option>
              {(meta.courses || []).map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name}
                </option>
              ))}
            </Select>
            <Select label="Batch" placeholder="" value={filters.batchId} onChange={(e) => handleFilterChange('batchId', e.target.value)}>
              <option value="">All Batches</option>
              {(meta.batches || []).map((b) => (
                <option key={b._id} value={b._id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </div>
        </Card>

        {/* Assessment Cards */}
        {listQuery.isLoading ? (
          <Card className="p-10 text-center text-sm text-slate-500">Loading assessments...</Card>
        ) : items.length === 0 ? (
          <Card className="p-10 text-center text-sm text-slate-500">
            No assessments found matching your criteria.
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {items.map((asm) => (
              <Card key={asm._id} className="p-4 flex flex-col justify-between gap-4 hover:border-primary-300 transition-colors">
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant={ASSESSMENT_TYPE_META[asm.assessmentType]?.badge || 'neutral'}>
                      {ASSESSMENT_TYPE_META[asm.assessmentType]?.label || asm.assessmentType}
                    </Badge>
                    <Badge variant={ASSESSMENT_STATUS_META[asm.status]?.badge || 'neutral'}>
                      {ASSESSMENT_STATUS_META[asm.status]?.label || asm.status}
                    </Badge>
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 line-clamp-2">{asm.title}</h3>
                  {asm.description && <p className="text-xs text-slate-600 line-clamp-2">{asm.description}</p>}

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs">
                    <div>
                      <span className="text-slate-400 block">Questions</span>
                      <span className="font-semibold text-slate-800">{asm.questionCount}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Total Marks</span>
                      <span className="font-semibold text-slate-800">{asm.totalMarks}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Duration</span>
                      <span className="font-semibold text-slate-800">{asm.durationMinutes} min</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                  <Button type="button" variant="secondary" size="sm" onClick={() => setDetailId(asm._id)}>
                    <FileText className="w-3.5 h-3.5 mr-1" /> Details
                  </Button>
                  {isStudent && ['published', 'active'].includes(asm.status) && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => navigate(`/dashboard/assessments/${encodeURIComponent(asm._id)}/attempt`)}
                    >
                      <Play className="w-3.5 h-3.5 mr-1" /> Take / Resume Exam
                    </Button>
                  )}
                  {isStaff && (
                    <Button type="button" variant="secondary" size="sm" onClick={() => setPreviewId(asm._id)}>
                      <Eye className="w-3.5 h-3.5 mr-1" /> Preview
                    </Button>
                  )}
                  {asm.capabilities?.canEdit && (
                    <Button type="button" size="sm" onClick={() => setBuilderState({ open: true, assessment: asm })}>
                      Configure
                    </Button>
                  )}
                </div>
              </Card>
            ))}
          </div>
        )}

        {pagination.totalPages > 1 && (
          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <span className="text-xs text-slate-600">
              Page {pagination.page} of {pagination.totalPages}
            </span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        )}
      </div>

      <AssessmentBuilderModal
        isOpen={builderState.open}
        onClose={() => setBuilderState({ open: false, assessment: null })}
        assessment={builderState.assessment}
        meta={meta}
        onOpenPreview={(id) => setPreviewId(id)}
      />

      <AssessmentDetailsModal
        isOpen={Boolean(detailId)}
        onClose={() => setDetailId(null)}
        assessmentId={detailId}
        onOpenBuilder={(asmDoc) => setBuilderState({ open: true, assessment: asmDoc })}
        onOpenPreview={(id) => setPreviewId(id)}
      />

      <AssessmentPreviewModal
        isOpen={Boolean(previewId)}
        onClose={() => setPreviewId(null)}
        assessmentId={previewId}
        allowAnswerKeyToggle={isStaff}
      />
    </DashboardLayout>
  );
};

export default AssessmentsPage;
