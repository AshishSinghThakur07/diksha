// client/src/pages/results/ResultsPage.jsx
// /dashboard/results — Admin & Teacher Result Management Dashboard (Module 33 Sprint 7; Student/Parent enriched in Sprint 8).

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, CheckCircle2, Eye, FileCheck, Plus, Send, Undo2 } from 'lucide-react';
import { DashboardLayout } from '../../layouts';
import { Button, Card, PageTitle } from '../../components/ui';
import { Badge, EmptyState, StatCard, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/data-display';
import { SearchInput, Select } from '../../components/forms';
import { useToast } from '../../components/feedback';
import { useAuth } from '../../context/AuthContext';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { getAssessmentMeta, listAssessments } from '../../services/assessmentService';
import { listQuizzes } from '../../services/quizService';
import {
  archiveResult,
  bulkTransitionResults,
  describeError,
  finalizeResult,
  getMyResults,
  getResultSummary,
  listResults,
  publishResult,
  submitResultForReview,
  unpublishResult,
} from '../../services/resultService';
import { ResultConsolidateModal } from '../../components/results/ResultConsolidateModal';
import { ResultDetailCorrectionModal } from '../../components/results/ResultDetailCorrectionModal';
import {
  RESULT_SOURCE_META,
  RESULT_STATUS_META,
  formatPercentage,
  formatScorePair,
} from '../../utils/resultPresentation';

const STAFF_ROLES = new Set(['owner', 'admin', 'teacher', 'institute_admin', 'branch_admin', 'tutor']);
const PUBLISH_ROLES = new Set(['owner', 'admin', 'institute_admin', 'branch_admin']);

export const ResultsPage = () => {
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const isStaff = STAFF_ROLES.has(user?.role);
  const canPublish = PUBLISH_ROLES.has(user?.role);

  const [searchText, setSearchText] = useState('');
  const debouncedSearch = useDebouncedValue(searchText, 300);
  const [statusFilter, setStatusFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  const [batchFilter, setBatchFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [consolidateOpen, setConsolidateOpen] = useState(false);
  const [activeResult, setActiveResult] = useState(null);

  const metaQuery = useQuery({
    queryKey: ['result-meta'],
    queryFn: getAssessmentMeta,
    enabled: Boolean(user && isStaff),
  });

  const sourcesQuery = useQuery({
    queryKey: ['result-sources'],
    queryFn: async () => {
      const [assData, qzData] = await Promise.all([
        listAssessments({ limit: 50 }),
        listQuizzes({ limit: 50 }),
      ]);
      return {
        assessments: assData.items || [],
        quizzes: qzData.items || [],
      };
    },
    enabled: Boolean(user && isStaff),
  });

  const summaryQuery = useQuery({
    queryKey: ['result-summary'],
    queryFn: getResultSummary,
    enabled: Boolean(user && isStaff),
  });

  const filterParams = useMemo(
    () => ({
      search: debouncedSearch,
      status: statusFilter,
      sourceType: sourceFilter,
      batchId: batchFilter,
      limit: 50,
    }),
    [debouncedSearch, statusFilter, sourceFilter, batchFilter]
  );

  const listQuery = useQuery({
    queryKey: ['results', isStaff ? 'staff' : 'own', filterParams],
    queryFn: () => (isStaff ? listResults(filterParams) : getMyResults(filterParams)),
    enabled: Boolean(user),
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['results'] });
    queryClient.invalidateQueries({ queryKey: ['result-summary'] });
    queryClient.invalidateQueries({ queryKey: ['result-audit'] });
  };

  const transitionMutation = useMutation({
    mutationFn: async ({ action, resultId }) => {
      if (action === 'review') return submitResultForReview(resultId, 'Submitted for review');
      if (action === 'finalize') return finalizeResult(resultId, 'Finalized from dashboard');
      if (action === 'publish') return publishResult(resultId, 'Published official result');
      if (action === 'unpublish') return unpublishResult(resultId, 'Withheld for verification');
      if (action === 'archive') return archiveResult(resultId, 'Archived record');
      return null;
    },
    onSuccess: () => {
      toast.success('Result status updated.');
      invalidateAll();
    },
    onError: (err) => toast.error(describeError(err).message),
  });

  const bulkMutation = useMutation({
    mutationFn: ({ action }) =>
      bulkTransitionResults({ resultIds: selectedIds, action, reason: `Bulk ${action} from results dashboard` }),
    onSuccess: (res) => {
      toast.success(`Processed ${res.succeededIds.length} result(s)${res.failed.length ? `, ${res.failed.length} skipped` : ''}.`);
      setSelectedIds([]);
      invalidateAll();
    },
    onError: (err) => toast.error(describeError(err).message),
  });

  const items = listQuery.data?.items || [];
  const summary = summaryQuery.data || {};
  const batches = metaQuery.data?.batches || [];

  const toggleSelect = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageTitle
          title="Results & Marksheets"
          subtitle={
            isStaff
              ? 'Consolidate verified evaluations, enforce finalization policies, publish official scorecards, and audit corrections.'
              : 'View your published official assessment and quiz results.'
          }
          onRefresh={invalidateAll}
          refreshing={listQuery.isFetching}
          actions={
            isStaff ? (
              <Button variant="primary" onClick={() => setConsolidateOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" />
                Consolidate Results
              </Button>
            ) : null
          }
        />

        {isStaff && (
          <section aria-label="Result overview">
            <h2 className="sr-only">Result Overview</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Total Results" value={summary.totalResults ?? 0} />
              <StatCard label="Awaiting Publication" value={summary.pendingPublicationCount ?? 0} />
              <StatCard label="Published" value={(summary.byStatus?.published ?? 0) + (summary.byStatus?.corrected ?? 0)} />
              <StatCard label="Pass Rate" value={formatPercentage(summary.passRate ?? 0)} />
            </div>
          </section>
        )}

        <Card>
          <Card.Body className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <SearchInput
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Search title, student, or term..."
                  className="w-64"
                />
                <Select
                  value={sourceFilter}
                  onChange={(e) => setSourceFilter(e.target.value)}
                  options={[
                    { value: '', label: 'All Sources' },
                    { value: 'assessment', label: 'Assessments' },
                    { value: 'quiz', label: 'Quizzes' },
                    { value: 'consolidated_term', label: 'Term Scorecards' },
                  ]}
                />
                {isStaff && (
                  <>
                    <Select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      options={[
                        { value: '', label: 'All Statuses' },
                        { value: 'draft', label: 'Draft' },
                        { value: 'pending_review', label: 'Pending Review' },
                        { value: 'finalized', label: 'Finalized' },
                        { value: 'published', label: 'Published' },
                        { value: 'corrected', label: 'Corrected' },
                        { value: 'archived', label: 'Archived' },
                      ]}
                    />
                    <Select
                      value={batchFilter}
                      onChange={(e) => setBatchFilter(e.target.value)}
                      options={[
                        { value: '', label: 'All Batches' },
                        ...batches.map((b) => ({ value: b._id, label: b.name })),
                      ]}
                    />
                  </>
                )}
              </div>

              {isStaff && selectedIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={bulkMutation.isPending}
                    onClick={() => bulkMutation.mutate({ action: 'finalize' })}
                  >
                    <FileCheck className="mr-1 h-3.5 w-3.5" />
                    Finalize ({selectedIds.length})
                  </Button>
                  {canPublish && (
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={bulkMutation.isPending}
                      onClick={() => bulkMutation.mutate({ action: 'publish' })}
                    >
                      <Send className="mr-1 h-3.5 w-3.5" />
                      Publish ({selectedIds.length})
                    </Button>
                  )}
                </div>
              )}
            </div>

            {items.length === 0 ? (
              <EmptyState
                title="No results found"
                description={
                  isStaff
                    ? 'Consolidate evaluated assessments, quizzes, or term records to populate results.'
                    : 'No published results are available yet.'
                }
              />
            ) : (
              <Table>
                <TableHead>
                  <TableRow>
                    {isStaff && <TableHeader className="w-10">Sel</TableHeader>}
                    {isStaff && <TableHeader>Student</TableHeader>}
                    <TableHeader>Title & Source</TableHeader>
                    <TableHeader>Marks</TableHeader>
                    <TableHeader>%</TableHeader>
                    <TableHeader>Grade / Outcome</TableHeader>
                    <TableHeader>Status</TableHeader>
                    <TableHeader className="text-right">Actions</TableHeader>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {items.map((row) => {
                    const stMeta = RESULT_STATUS_META[row.status] || { label: row.status, variant: 'secondary' };
                    const srcMeta = RESULT_SOURCE_META[row.sourceType] || { label: row.sourceType, variant: 'secondary' };
                    return (
                      <TableRow key={row._id}>
                        {isStaff && (
                          <TableCell>
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(row._id)}
                              onChange={() => toggleSelect(row._id)}
                            />
                          </TableCell>
                        )}
                        {isStaff && (
                          <TableCell>
                            <p className="font-medium text-slate-900">{row.student?.fullName || 'Student'}</p>
                            <p className="text-xs text-slate-500">
                              {row.student?.admissionNumber}
                              {row.batch?.name ? ` · ${row.batch.name}` : ''}
                            </p>
                          </TableCell>
                        )}
                        <TableCell>
                          <p className="font-medium text-slate-900">{row.title}</p>
                          <div className="mt-0.5 flex items-center gap-1.5">
                            <Badge variant={srcMeta.variant}>{srcMeta.label}</Badge>
                            {row.isProvisional && <Badge variant="warning">Provisional</Badge>}
                          </div>
                        </TableCell>
                        <TableCell>{formatScorePair(row.obtainedMarks, row.maximumMarks)}</TableCell>
                        <TableCell>
                          <span className="font-medium">{formatPercentage(row.percentage)}</span>
                          {row.rank ? <p className="text-xs text-slate-500">Rank #{row.rank}</p> : null}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-slate-900">{row.grade || '—'}</span>
                            <Badge variant={row.passed ? 'success' : 'danger'}>
                              {row.passed ? 'Pass' : 'Fail'}
                            </Badge>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant={stMeta.variant}>{stMeta.label}</Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1.5">
                            <Button size="sm" variant="secondary" onClick={() => setActiveResult(row)}>
                              <Eye className="mr-1 h-3.5 w-3.5" />
                              Details
                            </Button>
                            {isStaff && row.status === 'draft' && (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => transitionMutation.mutate({ action: 'review', resultId: row._id })}
                              >
                                Review
                              </Button>
                            )}
                            {isStaff && ['draft', 'pending_review'].includes(row.status) && !row.isProvisional && (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => transitionMutation.mutate({ action: 'finalize', resultId: row._id })}
                              >
                                <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                                Finalize
                              </Button>
                            )}
                            {canPublish && ['finalized', 'corrected'].includes(row.status) && !row.isProvisional && (
                              <Button
                                size="sm"
                                variant="primary"
                                onClick={() => transitionMutation.mutate({ action: 'publish', resultId: row._id })}
                              >
                                <Send className="mr-1 h-3.5 w-3.5" />
                                Publish
                              </Button>
                            )}
                            {canPublish && row.status === 'published' && (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => transitionMutation.mutate({ action: 'unpublish', resultId: row._id })}
                              >
                                <Undo2 className="mr-1 h-3.5 w-3.5" />
                                Unpublish
                              </Button>
                            )}
                            {canPublish && ['draft', 'finalized', 'published', 'corrected'].includes(row.status) && (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => transitionMutation.mutate({ action: 'archive', resultId: row._id })}
                              >
                                <Archive className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </Card.Body>
        </Card>
      </div>

      <ResultConsolidateModal
        isOpen={consolidateOpen}
        onClose={() => setConsolidateOpen(false)}
        assessments={sourcesQuery.data?.assessments || []}
        quizzes={sourcesQuery.data?.quizzes || []}
        batches={batches}
        onConsolidated={invalidateAll}
      />

      <ResultDetailCorrectionModal
        isOpen={Boolean(activeResult)}
        onClose={() => setActiveResult(null)}
        result={activeResult}
        isStaff={isStaff}
        canCorrect={isStaff}
        onCorrected={invalidateAll}
      />
    </DashboardLayout>
  );
};

export default ResultsPage;
