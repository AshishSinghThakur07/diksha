// client/src/components/assessments/AssessmentQuestionPickerModal.jsx
// Reusable Question Selection & Reproducible Seeded Random Pool Modal for Assessment Builder (Module 29).

import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CheckSquare, Shuffle, Square } from 'lucide-react';
import { Modal, useToast } from '../feedback';
import { Button, Tabs } from '../ui';
import { Input, NumberInput, SearchInput, Select, Switch } from '../forms';
import { Badge } from '../data-display';
import { listQuestionBanks, listQuestions } from '../../services/questionBankService';
import { addAssessmentQuestions, describeError, sampleAssessmentPool } from '../../services/assessmentService';
import {
  DIFFICULTY_LEVELS,
  QUESTION_TYPES,
  QUESTION_TYPE_META,
  getDifficultyBadgeProps,
} from '../../utils/questionBankPresentation';

export const AssessmentQuestionPickerModal = ({
  isOpen,
  onClose,
  assessment,
  existingQuestionIds = [],
  meta = {},
  onUpdated,
}) => {
  const toast = useToast();
  const [tab, setTab] = useState('manual');
  const [search, setSearch] = useState('');
  const [subjectId, setSubjectId] = useState(assessment?.subjectId ? String(assessment.subjectId) : '');
  const [questionType, setQuestionType] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);

  // Seeded pool state
  const [seed, setSeed] = useState(`seed-${Date.now()}`);
  const [poolBankId, setPoolBankId] = useState('');
  const [poolSubjectId, setPoolSubjectId] = useState(assessment?.subjectId ? String(assessment.subjectId) : '');
  const [poolType, setPoolType] = useState('all');
  const [poolDifficulty, setPoolDifficulty] = useState('all');
  const [requestedCount, setRequestedCount] = useState(5);
  const [replaceExisting, setReplaceExisting] = useState(false);

  const existingSet = new Set(existingQuestionIds.map(String));

  const questionsQuery = useQuery({
    queryKey: ['asm-picker-questions', search, subjectId, questionType, difficulty],
    queryFn: () =>
      listQuestions({
        search,
        subjectId,
        questionType,
        difficulty,
        status: 'published',
        limit: 30,
      }),
    enabled: Boolean(isOpen && tab === 'manual'),
  });

  const banksQuery = useQuery({
    queryKey: ['asm-picker-banks'],
    queryFn: () => listQuestionBanks({ limit: 50 }),
    enabled: Boolean(isOpen && tab === 'pool'),
  });

  const addMutation = useMutation({
    mutationFn: (items) => addAssessmentQuestions(assessment._id, items),
    onSuccess: (data) => {
      toast.success('Selected questions added and frozen to assessment snapshot.');
      setSelectedIds([]);
      onUpdated?.(data);
      onClose();
    },
    onError: (err) => toast.error(describeError(err, 'Failed to add selected questions.')),
  });

  const sampleMutation = useMutation({
    mutationFn: (payload) => sampleAssessmentPool(assessment._id, payload),
    onSuccess: (data) => {
      toast.success(`Sampled questions cleanly using seed "${seed}".`);
      onUpdated?.(data);
      onClose();
    },
    onError: (err) => toast.error(describeError(err, 'Could not sample questions from pool.')),
  });

  const items = questionsQuery.data?.items || [];

  const toggleId = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="xl"
      title={`Select Questions — ${assessment?.title || ''}`}
      footer={
        tab === 'manual' ? (
          <div className="flex items-center justify-between w-full">
            <span className="text-xs text-slate-500">{selectedIds.length} new question(s) selected</span>
            <div className="flex items-center gap-2">
              <Button type="button" variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="button"
                loading={addMutation.isPending}
                disabled={selectedIds.length === 0}
                onClick={() => addMutation.mutate(selectedIds.map((questionId) => ({ questionId })))}
              >
                Add Selected ({selectedIds.length})
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-end gap-2 w-full">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="button"
              loading={sampleMutation.isPending}
              onClick={() =>
                sampleMutation.mutate({
                  seed,
                  replaceExisting,
                  rules: [
                    {
                      questionBankId: poolBankId || null,
                      subjectId: poolSubjectId || null,
                      difficulty: poolDifficulty,
                      questionType: poolType,
                      requestedCount: Number(requestedCount || 1),
                    },
                  ],
                })
              }
            >
              <Shuffle className="w-4 h-4 mr-1.5" />
              Draw Reproducible Sample
            </Button>
          </div>
        )
      }
    >
      <div className="space-y-4">
        <Tabs
          activeKey={tab}
          onChange={setTab}
          tabs={[
            { key: 'manual', label: 'Browse & Pick Manually' },
            { key: 'pool', label: 'Seeded Random Pool' },
          ]}
        />

        {tab === 'manual' ? (
          <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
              <div className="md:col-span-2">
                <SearchInput
                  placeholder="Search published questions..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onClear={() => setSearch('')}
                />
              </div>
              <Select label="Subject" placeholder="" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
                <option value="">All Subjects</option>
                {(meta.subjects || []).map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name}
                  </option>
                ))}
              </Select>
              <Select label="Type" placeholder="" value={questionType} onChange={(e) => setQuestionType(e.target.value)}>
                <option value="">All Types</option>
                {QUESTION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {QUESTION_TYPE_META[t]?.label || t}
                  </option>
                ))}
              </Select>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <Select label="Difficulty" placeholder="" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
                <option value="">All Levels</option>
                {DIFFICULTY_LEVELS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </Select>
            </div>

            {questionsQuery.isLoading ? (
              <p className="py-8 text-center text-sm text-slate-500">Loading published questions...</p>
            ) : items.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">No published questions match these filters.</p>
            ) : (
              <div className="max-h-80 overflow-y-auto divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
                {items.map((q) => {
                  const id = String(q._id);
                  const alreadyIn = existingSet.has(id);
                  const checked = selectedIds.includes(id);
                  const diffProps = getDifficultyBadgeProps(q.difficulty);
                  return (
                    <button
                      key={id}
                      type="button"
                      disabled={alreadyIn}
                      onClick={() => toggleId(id)}
                      className={`w-full text-left px-3.5 py-2.5 flex items-start gap-3 transition-colors ${
                        alreadyIn ? 'bg-slate-50 opacity-50 cursor-not-allowed' : checked ? 'bg-primary-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <span className="mt-0.5 text-primary-600">
                        {checked || alreadyIn ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4 text-slate-400" />}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-slate-900 line-clamp-2">{q.questionText}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                          <Badge variant={QUESTION_TYPE_META[q.questionType]?.badge || 'neutral'}>
                            {QUESTION_TYPE_META[q.questionType]?.label || q.questionType}
                          </Badge>
                          <span className={`px-2 py-0.5 rounded border text-[11px] font-medium ${diffProps.colorClass}`}>
                            {diffProps.label}
                          </span>
                          <span className="text-slate-600">{q.marks} marks</span>
                          {alreadyIn && <Badge variant="neutral">Already Added</Badge>}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
            <p className="text-xs text-slate-600">
              Draws a deterministic, audit-reproducible sample from published Question Bank items using a cryptographic seed.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input label="Reproducible Seed" value={seed} onChange={(e) => setSeed(e.target.value)} />
              <NumberInput label="Question Count to Draw" min={1} max={100} value={requestedCount} onChange={(e) => setRequestedCount(e.target.value)} />
              <Select label="Collection Filter (Optional)" placeholder="" value={poolBankId} onChange={(e) => setPoolBankId(e.target.value)}>
                <option value="">All Accessible Questions</option>
                {(banksQuery.data?.items || []).map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name} ({b.questionCount})
                  </option>
                ))}
              </Select>
              <Select label="Subject" placeholder="" value={poolSubjectId} onChange={(e) => setPoolSubjectId(e.target.value)}>
                <option value="">Any Subject</option>
                {(meta.subjects || []).map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name}
                  </option>
                ))}
              </Select>
              <Select label="Question Type" placeholder="" value={poolType} onChange={(e) => setPoolType(e.target.value)}>
                <option value="all">All Types</option>
                {QUESTION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {QUESTION_TYPE_META[t]?.label || t}
                  </option>
                ))}
              </Select>
              <Select label="Difficulty" placeholder="" value={poolDifficulty} onChange={(e) => setPoolDifficulty(e.target.value)}>
                <option value="all">Any Difficulty</option>
                {DIFFICULTY_LEVELS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </Select>
            </div>
            <Switch
              label="Replace existing draft questions with newly drawn sample"
              checked={replaceExisting}
              onChange={(e) => setReplaceExisting(e.target.checked)}
            />
          </div>
        )}
      </div>
    </Modal>
  );
};
