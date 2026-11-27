// client/src/components/questionBank/QuestionPreviewModal.jsx
// Interactive Question Preview Modal supporting Student View vs Staff Answer-Key View (Module 26).

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Download, Eye, FileText, Lock, Unlock } from 'lucide-react';
import { Modal } from '../feedback';
import { Button } from '../ui';
import { Badge } from '../data-display';
import { Switch } from '../forms';
import { FilePreviewModal } from '../files';
import { downloadFile, previewQuestion } from '../../services/questionBankService';
import {
  OPTION_BASED_TYPES,
  getDifficultyBadgeProps,
  getStatusBadgeProps,
  getTypeBadgeProps,
} from '../../utils/questionBankPresentation';

export const QuestionPreviewModal = ({ isOpen, onClose, questionId }) => {
  const [showAnswerKey, setShowAnswerKey] = useState(false);
  const [previewFile, setPreviewFile] = useState(null);

  const { data, isLoading } = useQuery({
    queryKey: ['question-preview', questionId, showAnswerKey],
    queryFn: () => previewQuestion(questionId, showAnswerKey),
    enabled: Boolean(isOpen && questionId),
  });

  const question = data?.question || null;
  const typeMeta = getTypeBadgeProps(question?.questionType);
  const diffMeta = getDifficultyBadgeProps(question?.difficulty);
  const statusMeta = getStatusBadgeProps(question?.status);
  const correctSet = new Set(question?.answerKey?.correctOptionIds || []);

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        size="lg"
        title="Question Preview"
        footer={
          <div className="flex items-center justify-between w-full">
            <Switch
              label="Reveal Protected Answer Key & Explanation"
              checked={showAnswerKey}
              onChange={(e) => setShowAnswerKey(e.target.checked)}
            />
            <Button type="button" variant="secondary" onClick={onClose}>
              Close
            </Button>
          </div>
        }
      >
        {isLoading || !question ? (
          <div className="py-10 text-center text-sm text-slate-500">Loading question preview...</div>
        ) : (
          <div className="space-y-5">
            {/* Metadata Pills */}
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={typeMeta.badge}>{typeMeta.label}</Badge>
              <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${diffMeta.colorClass}`}>
                {diffMeta.label}
              </span>
              <Badge variant={statusMeta.badge}>{statusMeta.label}</Badge>
              <Badge variant="neutral">v{question.version}</Badge>
              <Badge variant="neutral">
                +{question.marks} {question.negativeMarks > 0 ? `/ -${question.negativeMarks}` : ''} marks
              </Badge>
              {question.subject?.name && <Badge variant="info">{question.subject.name}</Badge>}
              {question.chapterTitle && (
                <span className="text-xs text-slate-500">
                  {question.chapterNumber ? `Ch ${question.chapterNumber}: ` : ''}
                  {question.chapterTitle}
                  {question.topic ? ` • ${question.topic}` : ''}
                </span>
              )}
            </div>

            {/* Stem */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-sm sm:text-base font-medium text-slate-900 whitespace-pre-wrap leading-relaxed">
                {question.questionText}
              </p>

              {question.attachments?.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2">
                  {question.attachments.map((file) => (
                    <div
                      key={file.id}
                      className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
                    >
                      <FileText className="w-3.5 h-3.5 text-primary-600" />
                      <span className="font-medium text-slate-800">{file.originalName}</span>
                      <button
                        type="button"
                        onClick={() => setPreviewFile({ _id: file.id, ...file })}
                        className="text-primary-600 hover:underline inline-flex items-center gap-1"
                      >
                        <Eye className="w-3 h-3" /> View
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadFile(file.id, file.originalName)}
                        className="text-slate-600 hover:text-slate-900 inline-flex items-center gap-1"
                      >
                        <Download className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Type-Specific Render */}
            {OPTION_BASED_TYPES.has(question.questionType) ? (
              <div className="space-y-2">
                {(question.options || []).map((opt, idx) => {
                  const isCorrect = showAnswerKey && correctSet.has(opt.optionId);
                  return (
                    <div
                      key={opt.optionId || idx}
                      className={`flex items-center justify-between rounded-lg border px-4 py-2.5 text-sm ${
                        isCorrect
                          ? 'border-emerald-400 bg-emerald-50/70 text-emerald-900 font-medium'
                          : 'border-slate-200 bg-slate-50/40 text-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white text-xs font-semibold">
                          {String.fromCharCode(65 + idx)}
                        </span>
                        <span>{opt.text}</span>
                      </div>
                      {isCorrect && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/60 p-4 text-xs text-slate-500">
                {question.questionType === 'fill_blank'
                  ? `Student enters response inline (${question.typeConfig?.blankCount || 1} blank).`
                  : question.questionType === 'long_answer'
                    ? `Student submits essay response${
                        question.typeConfig?.minWordCount ? ` (min ${question.typeConfig.minWordCount} words)` : ''
                      }.`
                    : 'Student enters open-ended / subjective response.'}
              </div>
            )}

            {/* Answer Key & Explanation Panel */}
            {showAnswerKey && data?.includeAnswerKey ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2 text-sm">
                <div className="flex items-center gap-1.5 font-semibold text-emerald-900">
                  <Unlock className="w-4 h-4 text-emerald-600" />
                  Protected Answer Key & Solution
                </div>
                {question.answerKey?.acceptedAnswers?.length > 0 && (
                  <p className="text-xs text-emerald-900">
                    <strong>Accepted Answers:</strong> {question.answerKey.acceptedAnswers.join(' | ')}
                  </p>
                )}
                {question.answerKey?.sampleAnswer && (
                  <p className="text-xs text-emerald-900 whitespace-pre-wrap">
                    <strong>Model Answer:</strong> {question.answerKey.sampleAnswer}
                  </p>
                )}
                {question.answerKey?.rubric && (
                  <p className="text-xs text-emerald-900 whitespace-pre-wrap">
                    <strong>Rubric:</strong> {question.answerKey.rubric}
                  </p>
                )}
                {question.explanation && (
                  <p className="text-xs text-slate-700 whitespace-pre-wrap pt-1 border-t border-emerald-200/80">
                    <strong>Explanation:</strong> {question.explanation}
                  </p>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Lock className="w-3.5 h-3.5" />
                Student simulation mode — answer key hidden.
              </div>
            )}
          </div>
        )}
      </Modal>

      <FilePreviewModal
        isOpen={Boolean(previewFile)}
        onClose={() => setPreviewFile(null)}
        file={previewFile}
      />
    </>
  );
};
