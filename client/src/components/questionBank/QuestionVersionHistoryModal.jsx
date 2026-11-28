// client/src/components/questionBank/QuestionVersionHistoryModal.jsx
// Immutable Version History Timeline, Snapshot Inspector & Forward Restore Modal (Module 26).

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, History, RotateCcw } from 'lucide-react';
import { Alert, Modal, useToast } from '../feedback';
import { Button } from '../ui';
import { Input } from '../forms';
import { Badge } from '../data-display';
import {
  describeError,
  getQuestionVersionSnapshot,
  listQuestionVersions,
  restoreQuestionVersion,
} from '../../services/questionBankService';

export const QuestionVersionHistoryModal = ({ isOpen, onClose, question }) => {
  const questionId = question?._id;
  const queryClient = useQueryClient();
  const toast = useToast();
  const [selectedVersion, setSelectedVersion] = useState(null);
  const [changeNote, setChangeNote] = useState('');

  const listQuery = useQuery({
    queryKey: ['question-versions', questionId],
    queryFn: () => listQuestionVersions(questionId),
    enabled: Boolean(isOpen && questionId),
  });

  const versions = useMemo(() => listQuery.data?.versions || [], [listQuery.data?.versions]);

  useEffect(() => {
    if (!isOpen) return;
    setChangeNote('');
    if (versions.length > 0 && (!selectedVersion || !versions.some((v) => v.version === selectedVersion))) {
      setSelectedVersion(versions[0].version);
    }
  }, [isOpen, versions, selectedVersion]);

  const snapshotQuery = useQuery({
    queryKey: ['question-version-detail', questionId, selectedVersion],
    queryFn: () => getQuestionVersionSnapshot(questionId, selectedVersion, true),
    enabled: Boolean(isOpen && questionId && selectedVersion),
  });

  const restoreMutation = useMutation({
    mutationFn: () => restoreQuestionVersion(questionId, selectedVersion, changeNote || `Restored content from v${selectedVersion}`),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['questions'] });
      queryClient.invalidateQueries({ queryKey: ['question-summary'] });
      queryClient.invalidateQueries({ queryKey: ['question-preview', questionId] });
      queryClient.invalidateQueries({ queryKey: ['question-versions', questionId] });
      queryClient.invalidateQueries({ queryKey: ['question-detail', questionId] });
      toast.success(`Restored v${selectedVersion} as new v${updated.version}.`);
      setChangeNote('');
    },
    onError: (err) => toast.error(describeError(err, 'Failed to restore version.')),
  });

  const record = snapshotQuery.data || null;
  const snap = record?.snapshot || null;
  const canRestoreTarget =
    question?.capabilities?.canEdit &&
    selectedVersion &&
    selectedVersion !== listQuery.data?.currentVersion &&
    listQuery.data?.status !== 'archived';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="xl"
      title={`Version History — v${listQuery.data?.currentVersion || question?.version || 1}`}
      footer={
        <Button type="button" variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      {listQuery.isLoading ? (
        <div className="py-10 text-center text-sm text-slate-500">Loading immutable version timeline...</div>
      ) : (
        <div className="space-y-4">
          {listQuery.data?.usageCount > 0 && (
            <Alert variant="info" title="Assessment Referential Integrity Active">
              Used in {listQuery.data.usageCount} assessment(s). Restoring any historical snapshot creates a new forward version without overwriting existing snapshots.
            </Alert>
          )}

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            {/* Timeline */}
            <div className="md:col-span-5 space-y-2 max-h-[420px] overflow-y-auto pr-1">
              {versions.map((ver) => {
                const isSelected = ver.version === selectedVersion;
                const isCurrent = ver.version === listQuery.data?.currentVersion;
                return (
                  <button
                    key={ver.version}
                    type="button"
                    onClick={() => setSelectedVersion(ver.version)}
                    className={`w-full text-left rounded-xl border p-3 transition-colors ${
                      isSelected
                        ? 'border-primary-500 bg-primary-50/60 ring-1 ring-primary-200'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 inline-flex items-center gap-1.5">
                        <History className="w-3.5 h-3.5 text-primary-600" />
                        Version {ver.version}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Badge variant="neutral">{ver.changeType}</Badge>
                        {isCurrent && <Badge variant="success">Current</Badge>}
                      </div>
                    </div>
                    {ver.changeNote && <p className="mt-1 text-xs text-slate-600 line-clamp-2">{ver.changeNote}</p>}
                    <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-400">
                      <Clock className="w-3 h-3" />
                      <span>{ver.actor?.fullName || 'Instructor'}</span>
                      <span>•</span>
                      <span>{new Date(ver.createdAt).toLocaleString()}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected Snapshot */}
            <div className="md:col-span-7 rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
              {snapshotQuery.isLoading || !snap ? (
                <div className="py-12 text-center text-sm text-slate-500">Loading snapshot...</div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                    <div className="text-sm font-semibold text-slate-900">Snapshot v{record.version}</div>
                    <div className="flex items-center gap-2 text-xs text-slate-600">
                      <Badge variant="neutral">{snap.difficulty}</Badge>
                      <Badge variant="neutral">+{snap.marks} / -{snap.negativeMarks || 0}</Badge>
                      <Badge variant="info">{snap.status}</Badge>
                    </div>
                  </div>

                  <p className="text-sm text-slate-900 whitespace-pre-wrap">{snap.questionText}</p>

                  {snap.options?.length > 0 && (
                    <div className="space-y-1.5">
                      {snap.options.map((opt, idx) => {
                        const isCorrect = (snap.answerKey?.correctOptionIds || []).includes(opt.optionId);
                        return (
                          <div
                            key={opt.optionId || idx}
                            className={`flex items-center justify-between rounded-lg border px-3 py-1.5 text-xs ${
                              isCorrect ? 'border-emerald-300 bg-emerald-50 text-emerald-900 font-medium' : 'border-slate-200 bg-white text-slate-700'
                            }`}
                          >
                            <span>{opt.text}</span>
                            {isCorrect && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {snap.answerKey?.acceptedAnswers?.length > 0 && (
                    <p className="text-xs text-emerald-800">
                      <strong>Accepted Answers:</strong> {snap.answerKey.acceptedAnswers.join(' | ')}
                    </p>
                  )}

                  {snap.explanation && (
                    <p className="text-xs text-slate-600">
                      <strong>Explanation:</strong> {snap.explanation}
                    </p>
                  )}

                  {canRestoreTarget && (
                    <div className="pt-3 border-t border-slate-200 space-y-2.5">
                      <Input
                        label="Restore Note (optional)"
                        placeholder={`Reverted content to v${selectedVersion}`}
                        value={changeNote}
                        onChange={(e) => setChangeNote(e.target.value)}
                      />
                      <Button
                        type="button"
                        size="sm"
                        loading={restoreMutation.isPending}
                        onClick={() => restoreMutation.mutate()}
                      >
                        <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                        Restore v{selectedVersion} as New Version
                      </Button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
};
