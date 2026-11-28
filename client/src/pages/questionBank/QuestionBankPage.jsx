// client/src/pages/questionBank/QuestionBankPage.jsx
// /dashboard/question-bank — Centralized Institute Question Bank Management Workspace (Module 26).

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpenCheck, Download, FolderPlus, Play, Plus, Upload } from 'lucide-react';
import { DashboardLayout } from '../../layouts';
import { Button, Card, PageTitle, Tabs } from '../../components/ui';
import { Alert, ConfirmationDialog, useToast } from '../../components/feedback';
import { Badge, StatCard } from '../../components/data-display';
import { Select } from '../../components/forms';
import { useAuth } from '../../context/AuthContext';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { McqSimulatorModal } from '../../components/mcq';
import {
  BulkImportExportModal,
  QuestionBankCollectionsPanel,
  QuestionBankFilters,
  QuestionEditorModal,
  QuestionList,
  QuestionPreviewModal,
  QuestionVersionHistoryModal,
} from '../../components/questionBank';
import {
  addQuestionsToBank,
  archiveQuestion,
  describeError,
  getQuestionBankMeta,
  getQuestionSummary,
  listQuestionBanks,
  listQuestions,
  removeQuestionFromBank,
  restoreQuestion,
} from '../../services/questionBankService';

const STAFF_ROLES = new Set(['owner', 'admin', 'teacher', 'institute_admin', 'branch_admin', 'tutor']);

const INITIAL_FILTERS = {
  subjectId: '',
  courseId: '',
  questionType: '',
  difficulty: '',
  status: '',
  tag: '',
  questionBankId: '',
};

export const QuestionBankPage = () => {
  const { user } = useAuth();
  const isStaff = STAFF_ROLES.has(user?.role);

  const [activeTab, setActiveTab] = useState('questions');
  const [searchText, setSearchText] = useState('');
  const debouncedSearch = useDebouncedValue(searchText, 300);
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState([]);
  const [assignBankId, setAssignBankId] = useState('');

  const [editorState, setEditorState] = useState({ open: false, question: null });
  const [previewId, setPreviewId] = useState(null);
  const [historyQuestion, setHistoryQuestion] = useState(null);
  const [importExportState, setImportExportState] = useState({ open: false, tab: 'import' });
  const [confirmArchiveId, setConfirmArchiveId] = useState(null);
  const [simulatorOpen, setSimulatorOpen] = useState(false);

  const queryClient = useQueryClient();
  const toast = useToast();

  const metaQuery = useQuery({
    queryKey: ['question-bank-meta'],
    queryFn: getQuestionBankMeta,
    enabled: isStaff,
  });

  const summaryQuery = useQuery({
    queryKey: ['question-summary', filters.subjectId, filters.courseId],
    queryFn: () => getQuestionSummary({ subjectId: filters.subjectId, courseId: filters.courseId }),
    enabled: isStaff,
  });

  const banksQuery = useQuery({
    queryKey: ['question-banks'],
    queryFn: () => listQuestionBanks({ limit: 50 }),
    enabled: isStaff,
  });

  const effectiveQueryParams = useMemo(
    () => ({
      ...filters,
      search: debouncedSearch,
      page,
      limit: 15,
    }),
    [filters, debouncedSearch, page]
  );

  const questionsQuery = useQuery({
    queryKey: ['questions', effectiveQueryParams],
    queryFn: () => listQuestions(effectiveQueryParams),
    enabled: isStaff,
  });

  const archiveMutation = useMutation({
    mutationFn: ({ id, restore }) => (restore ? restoreQuestion(id) : archiveQuestion(id)),
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ['questions'] });
      queryClient.invalidateQueries({ queryKey: ['question-summary'] });
      toast.success(vars.restore ? 'Question restored to draft.' : 'Question archived.');
      setConfirmArchiveId(null);
    },
    onError: (err) => toast.error(describeError(err, 'Could not update question status.')),
  });

  const assignMutation = useMutation({
    mutationFn: ({ bankId, questionIds }) => addQuestionsToBank(bankId, questionIds),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['question-banks'] });
      queryClient.invalidateQueries({ queryKey: ['questions'] });
      toast.success(`Added ${res.addedCount} question(s) to collection (${res.skippedCount} already linked).`);
      setSelectedIds([]);
      setAssignBankId('');
    },
    onError: (err) => toast.error(describeError(err, 'Failed to add selected questions to bank.')),
  });

  const removeFromBankMutation = useMutation({
    mutationFn: ({ bankId, questionId }) => removeQuestionFromBank(bankId, questionId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['question-banks'] });
      queryClient.invalidateQueries({ queryKey: ['questions'] });
      toast.success('Removed question reference from this collection.');
    },
    onError: (err) => toast.error(describeError(err, 'Failed to remove question from collection.')),
  });

  const handleFilterChange = (field, value) => {
    setFilters((prev) => ({ ...prev, [field]: value }));
    setPage(1);
  };

  const handleResetFilters = () => {
    setSearchText('');
    setFilters(INITIAL_FILTERS);
    setPage(1);
  };

  const handleToggleSelect = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSelectAllVisible = (visibleIds, shouldSelect) => {
    if (shouldSelect) {
      setSelectedIds((prev) => [...new Set([...prev, ...visibleIds])]);
    } else {
      const visibleSet = new Set(visibleIds);
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    }
  };

  const meta = metaQuery.data || {};
  const summary = summaryQuery.data || {};
  const banks = banksQuery.data?.questionBanks || [];
  const activeBank = banks.find((b) => String(b._id) === String(filters.questionBankId)) || null;
  const editableBanks = banks.filter((b) => b.capabilities?.canManageItems);

  if (!isStaff) {
    return (
      <DashboardLayout>
        <div className="p-6 max-w-2xl mx-auto">
          <Alert variant="warning" title="Authorized Staff Workspace Only">
            Private institute question banks and answer keys are restricted to instructors and institute administrators.
          </Alert>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <PageTitle
            title="Question Bank"
            subtitle="Author, tag, organize, version, and bulk-import reusable questions across subjects and assessments."
          />

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setImportExportState({ open: true, tab: 'import' })}
            >
              <Upload className="w-4 h-4 mr-1.5" />
              Bulk Import
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setImportExportState({ open: true, tab: 'export' })}
            >
              <Download className="w-4 h-4 mr-1.5" />
              Export
            </Button>
            <Button
              type="button"
              onClick={() => setEditorState({ open: true, question: null })}
            >
              <Plus className="w-4 h-4 mr-1.5" />
              New Question
            </Button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Total Questions" value={summary.total ?? 0} helperText="Scoped to your institute role" />
          <StatCard label="Published Ready" value={summary.byStatus?.published ?? 0} helperText="Available for assessments" />
          <StatCard label="Drafts" value={summary.byStatus?.draft ?? 0} helperText="Work in progress" />
          <StatCard label="Collections" value={banks.filter((b) => b.status === 'active').length} helperText="Reusable bank groups" />
        </div>

        <Tabs
          value={activeTab}
          onChange={setActiveTab}
          tabs={[
            { id: 'questions', label: `Questions Repository (${questionsQuery.data?.pagination?.total ?? 0})` },
            { id: 'collections', label: `Collections (${banks.length})` },
          ]}
        />

        {activeTab === 'collections' ? (
          <QuestionBankCollectionsPanel
            banks={banks}
            meta={meta}
            selectedBankId={filters.questionBankId}
            isLoading={banksQuery.isLoading}
            onSelectBank={(bankId) => {
              handleFilterChange('questionBankId', bankId);
              if (bankId) setActiveTab('questions');
            }}
          />
        ) : (
          <div className="space-y-4">
            <QuestionBankFilters
              searchText={searchText}
              onSearchChange={(val) => {
                setSearchText(val);
                setPage(1);
              }}
              filters={filters}
              onFilterChange={handleFilterChange}
              onReset={handleResetFilters}
              meta={meta}
            />

            {activeBank && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary-200 bg-primary-50/70 px-4 py-2.5 text-sm">
                <div className="flex items-center gap-2 text-primary-900">
                  <BookOpenCheck className="w-4 h-4 text-primary-600" />
                  <span>
                    Viewing Collection: <strong>{activeBank.name}</strong>
                  </span>
                  <Badge variant="info">{activeBank.questionCount} item(s)</Badge>
                </div>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="secondary" size="sm" onClick={() => setSimulatorOpen(true)}>
                    <Play className="w-3.5 h-3.5 mr-1" />
                    Test Collection MCQs
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => handleFilterChange('questionBankId', '')}>
                    Clear Collection Filter
                  </Button>
                </div>
              </div>
            )}

            {selectedIds.length > 0 && (
              <Card className="p-3.5 border-primary-300 bg-primary-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span className="text-sm font-medium text-primary-950">
                  {selectedIds.length} question(s) selected
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" variant="secondary" size="sm" onClick={() => setSimulatorOpen(true)}>
                    <Play className="w-3.5 h-3.5 mr-1" />
                    Simulate MCQs
                  </Button>
                  <div className="min-w-[220px]">
                    <Select
                      placeholder="Choose collection..."
                      value={assignBankId}
                      onChange={(e) => setAssignBankId(e.target.value)}
                    >
                      {editableBanks.map((b) => (
                        <option key={b._id} value={b._id}>{b.name}</option>
                      ))}
                    </Select>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    disabled={!assignBankId}
                    loading={assignMutation.isPending}
                    onClick={() => assignMutation.mutate({ bankId: assignBankId, questionIds: selectedIds })}
                  >
                    <FolderPlus className="w-3.5 h-3.5 mr-1" />
                    Add to Collection
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setSelectedIds([])}>
                    Clear
                  </Button>
                </div>
              </Card>
            )}

            {questionsQuery.isError && (
              <Alert variant="error" title="Unable to load questions">
                {describeError(questionsQuery.error, 'Please try refreshing the page.')}
              </Alert>
            )}

            <QuestionList
              questions={questionsQuery.data?.questions || []}
              pagination={questionsQuery.data?.pagination}
              isLoading={questionsQuery.isLoading}
              selectedIds={selectedIds}
              onToggleSelect={handleToggleSelect}
              onSelectAllVisible={handleSelectAllVisible}
              onPageChange={setPage}
              onPreview={(q) => setPreviewId(q._id)}
              onEdit={(q) => setEditorState({ open: true, question: q })}
              onHistory={(q) => setHistoryQuestion(q)}
              onArchive={(id) => setConfirmArchiveId(id)}
              onRestore={(id) => archiveMutation.mutate({ id, restore: true })}
              activeBankId={filters.questionBankId}
              onRemoveFromBank={(bankId, questionId) => removeFromBankMutation.mutate({ bankId, questionId })}
              onCreateNew={() => setEditorState({ open: true, question: null })}
            />
          </div>
        )}
      </div>

      <QuestionEditorModal
        isOpen={editorState.open}
        onClose={() => setEditorState({ open: false, question: null })}
        question={editorState.question}
        meta={meta}
        defaultBankId={filters.questionBankId}
      />

      <QuestionPreviewModal
        isOpen={Boolean(previewId)}
        onClose={() => setPreviewId(null)}
        questionId={previewId}
      />

      <QuestionVersionHistoryModal
        isOpen={Boolean(historyQuestion)}
        onClose={() => setHistoryQuestion(null)}
        question={historyQuestion}
      />

      <BulkImportExportModal
        isOpen={importExportState.open}
        onClose={() => setImportExportState({ open: false, tab: 'import' })}
        initialTab={importExportState.tab}
        meta={meta}
        activeFilters={{ ...filters, search: debouncedSearch }}
      />

      <ConfirmationDialog
        isOpen={Boolean(confirmArchiveId)}
        onClose={() => setConfirmArchiveId(null)}
        onConfirm={() => archiveMutation.mutate({ id: confirmArchiveId, restore: false })}
        loading={archiveMutation.isPending}
        title="Archive Question?"
        message="Archived questions are hidden from active searches and cannot be added to new assessments, but historical snapshots remain preserved."
        confirmText="Archive Question"
        variant="danger"
      />

      <McqSimulatorModal
        isOpen={simulatorOpen}
        onClose={() => setSimulatorOpen(false)}
        questionIds={selectedIds}
        questionBankId={filters.questionBankId}
      />
    </DashboardLayout>
  );
};

export default QuestionBankPage;
