// client/src/components/mcq/MCQQuestionRenderer.jsx
// Unified Reusable MCQ Question Renderer dispatching Single-Choice, Multiple-Choice, and True/False components (Module 27).

import { useState } from 'react';
import { Download, Eraser, Eye, FileText, Flag } from 'lucide-react';
import { Button, Card } from '../ui';
import { Badge } from '../data-display';
import { FilePreviewModal } from '../files';
import { downloadFile } from '../../services/questionBankService';
import {
  getDifficultyBadgeProps,
  getTypeBadgeProps,
} from '../../utils/questionBankPresentation';
import { SingleChoiceQuestion } from './SingleChoiceQuestion';
import { MultipleChoiceQuestion } from './MultipleChoiceQuestion';
import { TrueFalseQuestion } from './TrueFalseQuestion';

const RENDERER_BY_TYPE = Object.freeze({
  single_choice: SingleChoiceQuestion,
  multiple_choice: MultipleChoiceQuestion,
  true_false: TrueFalseQuestion,
});

export const MCQQuestionRenderer = ({
  question,
  questionNumber = 1,
  totalQuestions = 1,
  selectedOptionIds = [],
  flaggedForReview = false,
  onChangeSelection,
  onClearSelection,
  onToggleFlag,
  disabled = false,
  showCorrectKey = false,
  correctOptionIds = [],
  explanation = '',
}) => {
  const [previewFile, setPreviewFile] = useState(null);

  if (!question) return null;

  const qId = String(question.questionId || question._id || '');
  const OptionComponent = RENDERER_BY_TYPE[question.questionType] || SingleChoiceQuestion;
  const typeMeta = getTypeBadgeProps(question.questionType);
  const diffMeta = getDifficultyBadgeProps(question.difficulty);

  return (
    <>
      <Card className="p-4 sm:p-6 space-y-5">
        {/* Top Metadata & Actions Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white">
              Q{questionNumber}
              {totalQuestions > 1 ? ` / ${totalQuestions}` : ''}
            </span>
            <Badge variant={typeMeta.badge}>{typeMeta.label}</Badge>
            <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${diffMeta.colorClass}`}>
              {diffMeta.label}
            </span>
            <Badge variant="neutral">
              +{question.marks} {question.negativeMarks > 0 ? `/ -${question.negativeMarks}` : ''} marks
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onToggleFlag && !disabled && (
              <Button
                type="button"
                size="sm"
                variant={flaggedForReview ? 'primary' : 'secondary'}
                onClick={() => onToggleFlag(qId)}
                aria-pressed={flaggedForReview}
                className={flaggedForReview ? 'bg-amber-600 hover:bg-amber-700 border-amber-600 text-white' : ''}
              >
                <Flag className="w-3.5 h-3.5 mr-1.5" />
                {flaggedForReview ? 'Flagged' : 'Mark for Review'}
              </Button>
            )}

            {onClearSelection && !disabled && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={selectedOptionIds.length === 0}
                onClick={() => onClearSelection(qId)}
              >
                <Eraser className="w-3.5 h-3.5 mr-1.5" />
                Clear
              </Button>
            )}
          </div>
        </div>

        {/* Question Stem & Attachments */}
        <div className="space-y-3">
          {question.topic && <div className="text-xs font-medium text-slate-500">Topic: {question.topic}</div>}
          <p className="text-sm sm:text-base font-medium text-slate-900 whitespace-pre-wrap leading-relaxed">
            {question.questionText}
          </p>

          {question.attachments?.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {question.attachments.map((file) => {
                const fid = String(file.id || file._id);
                return (
                  <div
                    key={fid}
                    className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
                  >
                    <FileText className="w-3.5 h-3.5 text-primary-600" />
                    <span className="font-medium text-slate-800">{file.originalName}</span>
                    <button
                      type="button"
                      onClick={() => setPreviewFile({ _id: fid, ...file })}
                      className="text-primary-600 hover:underline inline-flex items-center gap-1"
                    >
                      <Eye className="w-3 h-3" /> View
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadFile(fid, file.originalName)}
                      aria-label={`Download ${file.originalName}`}
                      className="text-slate-600 hover:text-slate-900"
                    >
                      <Download className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Option Selector */}
        <OptionComponent
          questionId={qId}
          optionLabelPrefix={`Q${questionNumber}`}
          options={question.options || []}
          selectedOptionIds={selectedOptionIds}
          onChange={(nextIds) => onChangeSelection && onChangeSelection(qId, nextIds)}
          disabled={disabled}
          partialMarkingAllowed={Boolean(question.partialMarkingAllowed)}
          showCorrectKey={showCorrectKey}
          correctOptionIds={correctOptionIds}
        />

        {/* Post-Evaluation Explanation (only rendered when key/explanation explicitly provided) */}
        {showCorrectKey && explanation && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 text-xs sm:text-sm text-slate-800">
            <strong className="text-emerald-900">Explanation:</strong>{' '}
            <span className="whitespace-pre-wrap">{explanation}</span>
          </div>
        )}
      </Card>

      <FilePreviewModal
        isOpen={Boolean(previewFile)}
        onClose={() => setPreviewFile(null)}
        file={previewFile}
      />
    </>
  );
};
