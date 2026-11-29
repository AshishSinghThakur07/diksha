// client/src/pages/quizzes/QuizzesPage.jsx
// /dashboard/quizzes — Staff Quiz Builder & Analytics + Student Discovery & Self-Practice Generator (Module 32).

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart3, CheckCircle2, Clock, Edit3, Play, Plus, Sparkles, XCircle } from 'lucide-react';
import { DashboardLayout } from '../../layouts';
import { Button, Card, PageTitle } from '../../components/ui';
import { Badge, StatCard } from '../../components/data-display';
import { Input, NumberInput, SearchInput, Select } from '../../components/forms';
import { useToast } from '../../components/feedback';
import { useAuth } from '../../context/AuthContext';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { getAssessmentMeta } from '../../services/assessmentService';
import {
  closeQuiz,
  createSelfPracticeQuiz,
  describeError,
  listAvailableQuizzes,
  listQuizzes,
  publishQuiz,
} from '../../services/quizService';
import { QuizBuilderModal } from '../../components/quizzes/QuizBuilderModal';
import { QuizTeacherOverviewModal } from '../../components/quizzes/QuizTeacherOverviewModal';
import {
  ELIGIBILITY_BADGE_META,
  QUIZ_STATUS_META,
  QUIZ_TYPE_META,
  TEACHER_QUIZ_TYPES,
  formatQuizDuration,
  selfPracticeFormSchema,
} from '../../utils/quizPresentation';

const STAFF_ROLES = new Set(['owner', 'admin', 'teacher', 'institute_admin', 'branch_admin', 'tutor']);

export const QuizzesPage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const isStaff = STAFF_ROLES.has(user?.role);
  const isStudent = user?.role === 'student';

  const [searchText, setSearchText] = useState('');
  const debouncedSearch = useDebouncedValue(searchText, 300);
  const [quizTypeFilter, setQuizTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [builderState, setBuilderState] = useState({ open: false, quiz: null });
  const [overviewQuizId, setOverviewQuizId] = useState(null);
  const [showPracticeBox, setShowPracticeBox] = useState(false);

  const metaQuery = useQuery({
    queryKey: ['quiz-academic-meta'],
    queryFn: getAssessmentMeta,
    enabled: Boolean(user),
  });

  const queryParams = useMemo(
    () => ({ search: debouncedSearch, quizType: quizTypeFilter, status: statusFilter, limit: 24 }),
    [debouncedSearch, quizTypeFilter, statusFilter]
  );

  const listQuery = useQuery({
    queryKey: ['quizzes', isStaff ? 'staff' : 'student', queryParams],
    queryFn: () => (isStaff ? listQuizzes(queryParams) : listAvailableQuizzes(queryParams)),
    enabled: Boolean(user),
  });

  const practiceForm = useForm({
    resolver: zodResolver(selfPracticeFormSchema),
    defaultValues: { title: '', subjectId: '', difficulty: 'all', questionCount: 5, durationMinutes: '' },
  });

  const selfPracticeMutation = useMutation({
    mutationFn: (vals) =>
      createSelfPracticeQuiz({
        ...(vals.title?.trim() ? { title: vals.title.trim() } : {}),
        ...(vals.subjectId ? { subjectId: vals.subjectId } : {}),
        difficulty: vals.difficulty,
        questionCount: Number(vals.questionCount || 5),
        durationMinutes: vals.durationMinutes ? Number(vals.durationMinutes) : null,
      }),
    onSuccess: (created) => {
      toast.success('Self-practice quiz generated!');
      queryClient.invalidateQueries({ queryKey: ['quizzes'] });
      navigate(`/dashboard/quizzes/${created._id}/play`);
    },
    onError: (err) => toast.error(describeError(err, 'Could not build self-practice quiz from pool.')),
  });

  const publishMut = useMutation({
    mutationFn: (id) => publishQuiz(id),
    onSuccess: () => {
      toast.success('Quiz published.');
      queryClient.invalidateQueries({ queryKey: ['quizzes'] });
    },
    onError: (err) => toast.error(describeError(err, 'Could not publish quiz.')),
  });

  const closeMut = useMutation({
    mutationFn: (id) => closeQuiz(id),
    onSuccess: () => {
      toast.success('Quiz closed.');
      queryClient.invalidateQueries({ queryKey: ['quizzes'] });
    },
    onError: (err) => toast.error(describeError(err, 'Could not close quiz.')),
  });

  const items = listQuery.data?.items || [];
  const subjects = metaQuery.data?.subjects || [];

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <PageTitle
            title="Interactive Quizzes"
            subtitle={
              isStaff
                ? 'Design practice, topic revision & classroom quizzes with Question Bank integration and analytics.'
                : 'Take assigned classroom quizzes, launch custom self-practice sets, and review instant explanations.'
            }
          />
          <div className="flex items-center gap-2">
            {isStudent && (
              <Button type="button" onClick={() => setShowPracticeBox((v) => !v)}>
                <Sparkles className="w-4 h-4 mr-1.5" />
                {showPracticeBox ? 'Hide Practice Builder' : 'Self-Practice Quiz'}
              </Button>
            )}
            {isStaff && (
              <Button type="button" onClick={() => setBuilderState({ open: true, quiz: null })}>
                <Plus className="w-4 h-4 mr-1.5" /> Create Quiz
              </Button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <StatCard label="Available Quizzes" value={items.length} />
          <StatCard
            label={isStaff ? 'Active / Published' : 'Ready to Attempt'}
            value={
              isStaff
                ? items.filter((q) => q.status === 'active' || q.status === 'published').length
                : items.filter((q) => q.eligibility?.canStart || q.eligibility?.canResume).length
            }
          />
          <StatCard
            label={isStaff ? 'Total Attempts Logged' : 'Practice Quizzes'}
            value={
              isStaff
                ? items.reduce((s, q) => s + Number(q.attemptCount || 0), 0)
                : items.filter((q) => q.isSelfPractice).length
            }
          />
        </div>

        {isStudent && showPracticeBox && (
          <Card className="p-5 border-primary-200 bg-primary-50/20 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">Generate Self-Practice Quiz</h3>
            <form
              onSubmit={practiceForm.handleSubmit((v) => selfPracticeMutation.mutate(v))}
              className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
            >
              <Input label="Custom Title (optional)" placeholder="Quick Topic Drill" {...practiceForm.register('title')} />
              <Select label="Subject" {...practiceForm.register('subjectId')}>
                <option value="">Any Subject</option>
                {subjects.map((s) => (
                  <option key={s._id} value={String(s._id)}>{s.name}</option>
                ))}
              </Select>
              <Select label="Difficulty" {...practiceForm.register('difficulty')}>
                <option value="all">Mixed</option>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </Select>
              <NumberInput label="Questions (1-50)" min={1} max={50} {...practiceForm.register('questionCount')} />
              <Button type="submit" disabled={selfPracticeMutation.isPending}>
                {selfPracticeMutation.isPending ? 'Generating...' : 'Generate & Play'}
              </Button>
            </form>
          </Card>
        )}

        <Card className="p-4 flex flex-wrap gap-3 items-center">
          <div className="flex-1 min-w-[200px]">
            <SearchInput value={searchText} onChange={(e) => setSearchText(e.target.value)} placeholder="Search quizzes..." />
          </div>
          <div className="w-44">
            <Select value={quizTypeFilter} onChange={(e) => setQuizTypeFilter(e.target.value)}>
              <option value="">All Quiz Types</option>
              {TEACHER_QUIZ_TYPES.map((t) => (
                <option key={t} value={t}>{QUIZ_TYPE_META[t]?.label || t}</option>
              ))}
              {isStudent && <option value="self_practice">Self-Practice</option>}
            </Select>
          </div>
          {isStaff && (
            <div className="w-40">
              <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="">Active & Drafts</option>
                <option value="draft">Draft</option>
                <option value="active">Active</option>
                <option value="closed">Closed</option>
              </Select>
            </div>
          )}
        </Card>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((q) => {
            const typeMeta = QUIZ_TYPE_META[q.quizType] || { label: q.quizType, badge: 'neutral' };
            const statusMeta = QUIZ_STATUS_META[q.status] || { label: q.status, badge: 'neutral' };
            const eligMeta = q.eligibility ? ELIGIBILITY_BADGE_META[q.eligibility.reasonCode] : null;

            return (
              <Card key={q._id} className="p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant={typeMeta.badge}>{typeMeta.label}</Badge>
                    <Badge variant={eligMeta ? eligMeta.badge : statusMeta.badge}>
                      {eligMeta ? eligMeta.label : statusMeta.label}
                    </Badge>
                  </div>
                  <h3 className="text-base font-bold text-slate-900">{q.title}</h3>
                  {q.description && <p className="text-xs text-slate-600 line-clamp-2">{q.description}</p>}

                  <div className="flex flex-wrap gap-3 text-xs text-slate-600 pt-1">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> {formatQuizDuration(q.durationMinutes)}
                    </span>
                    <span>{q.questionCount} Questions · {q.totalMarks} Marks</span>
                  </div>

                  {q.bestScoreSummary && (
                    <div className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-2.5 py-1.5">
                      Best Score: {q.bestScoreSummary.awardedMarks}/{q.bestScoreSummary.maximumMarks} ({q.bestScoreSummary.percentage}%)
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-100">
                  {isStaff ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => setBuilderState({ open: true, quiz: q })}
                      >
                        <Edit3 className="w-3.5 h-3.5 mr-1" /> Edit
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => setOverviewQuizId(q._id)}
                      >
                        <BarChart3 className="w-3.5 h-3.5 mr-1" /> Analytics
                      </Button>
                      {q.status === 'draft' && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={q.questionCount === 0}
                          onClick={() => publishMut.mutate(q._id)}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Publish
                        </Button>
                      )}
                      {(q.status === 'active' || q.status === 'published') && (
                        <Button type="button" size="sm" variant="ghost" onClick={() => closeMut.mutate(q._id)}>
                          <XCircle className="w-3.5 h-3.5 mr-1" /> Close
                        </Button>
                      )}
                    </>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      className="w-full"
                      onClick={() => navigate(`/dashboard/quizzes/${q._id}/play`)}
                    >
                      <Play className="w-3.5 h-3.5 mr-1.5" />
                      {q.eligibility?.canResume ? 'Resume Quiz' : 'Open Quiz'}
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
          {items.length === 0 && !listQuery.isLoading && (
            <Card className="col-span-full p-8 text-center text-sm text-slate-500">
              No quizzes matched your filters.
            </Card>
          )}
        </div>
      </div>

      {builderState.open && (
        <QuizBuilderModal
          isOpen={builderState.open}
          quiz={builderState.quiz}
          meta={metaQuery.data || {}}
          onClose={() => setBuilderState({ open: false, quiz: null })}
        />
      )}

      {overviewQuizId && (
        <QuizTeacherOverviewModal
          isOpen={Boolean(overviewQuizId)}
          quizId={overviewQuizId}
          onClose={() => setOverviewQuizId(null)}
        />
      )}
    </DashboardLayout>
  );
};

export default QuizzesPage;
