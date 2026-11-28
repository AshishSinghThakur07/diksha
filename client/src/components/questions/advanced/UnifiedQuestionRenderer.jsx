// client/src/components/questions/advanced/UnifiedQuestionRenderer.jsx
// Unified Polymorphic Question Renderer seamlessly combining Module 27 MCQ renderers & Module 28 Advanced renderers.

import { useState } from 'react';
import { Download, Eraser, Eye, FileText, Flag } from 'lucide-react';
import { Button, Card } from '../../ui';
import { Badge } from '../../data-display';
import { FilePreviewModal } from '../../files';
import { downloadFile } from '../../../services/questionBankService';
import {
  getDifficultyBadgeProps,
  getTypeBadgeProps,
} from '../../../utils/questionBankPresentation';
import { SingleChoiceQuestion } from '../../mcq/SingleChoiceQuestion';
import { MultipleChoiceQuestion } from '../../mcq/MultipleChoiceQuestion';
import { TrueFalseQuestion } from '../../mcq/TrueFalseQuestion';
import { FillBlankRenderer } from './FillBlankRenderer';
import { ShortAnswerRenderer } from './ShortAnswerRenderer';
import { LongAnswerRenderer } from './LongAnswerRenderer';
import { MatchingRenderer } from './MatchingRenderer';
import { OrderingRenderer } from './OrderingRenderer';
import { NumericalRenderer } from './NumericalRenderer';
import { PassageRenderer } from './PassageRenderer';
import { ImageQuestionRenderer } from './ImageQuestionRenderer';
import { MultiPartQuestionRenderer } from './MultiPartQuestionRenderer';

export const UnifiedQuestionRenderer = ({
  question,
  questionNumber = 1,
  totalQuestions = 1,
  value = {},
  flaggedForReview = false,
  onChange,
  onClear,
  onToggleFlag,
  disabled = false,
  showCorrectKey = false,
  answerKey = null,
  explanation = '',
}) => {
  const [previewFile, setPreviewFile] = useState(null);

  if (!question) return null;

  const qId = String(question.questionId || question._id || '');
  const qType = question.questionType;
  const typeMeta = getTypeBadgeProps(qType);
  const diffMeta = getDifficultyBadgeProps(question.difficulty);

  return (
    <>
      <Card className="p-4 sm:p-6 space-y-5">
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
            <Badge variant="neutral">
              {question.evaluationMethod === 'manual' ? 'Manual Eval' : question.evaluationMethod === 'hybrid' ? 'Hybrid Eval' : 'Auto Eval'}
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
            {onClear && !disabled && (
              <Button type="button" size="sm" variant="ghost" onClick={() => onClear(qId)}>
                <Eraser className="w-3.5 h-3.5 mr-1.5" />
                Clear
              </Button>
            )}
          </div>
        </div>

        <div className="space-y-3">
          {question.topic && <div className="text-xs font-medium text-slate-500">Topic: {question.topic}</div>}
          <p className="text-sm sm:text-base font-medium text-slate-900 whitespace-pre-wrap leading-relaxed">
            {question.questionText}
          </p>

          {qType !== 'image_based' && question.attachments?.length > 0 && (
            <div className="flex flex-wrap gap-2">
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

        {qType === 'single_choice' && (
          <SingleChoiceQuestion
            questionId={qId}
            optionLabelPrefix={`Q${questionNumber}`}
            options={question.options || []}
            selectedOptionIds={value?.selectedOptionIds || []}
            onChange={(ids) => onChange && onChange(qId, { ...value, selectedOptionIds: ids })}
            disabled={disabled}
            showCorrectKey={showCorrectKey}
            correctOptionIds={answerKey?.correctOptionIds || []}
          />
        )}
        {qType === 'multiple_choice' && (
          <MultipleChoiceQuestion
            questionId={qId}
            optionLabelPrefix={`Q${questionNumber}`}
            options={question.options || []}
            selectedOptionIds={value?.selectedOptionIds || []}
            onChange={(ids) => onChange && onChange(qId, { ...value, selectedOptionIds: ids })}
            disabled={disabled}
            partialMarkingAllowed={Boolean(question.partialMarkingAllowed)}
            showCorrectKey={showCorrectKey}
            correctOptionIds={answerKey?.correctOptionIds || []}
          />
        )}
        {qType === 'true_false' && (
          <TrueFalseQuestion
            questionId={qId}
            optionLabelPrefix={`Q${questionNumber}`}
            options={question.options || []}
            selectedOptionIds={value?.selectedOptionIds || []}
            onChange={(ids) => onChange && onChange(qId, { ...value, selectedOptionIds: ids })}
            disabled={disabled}
            showCorrectKey={showCorrectKey}
            correctOptionIds={answerKey?.correctOptionIds || []}
          />
        )}
        {qType === 'fill_blank' && (
          <FillBlankRenderer
            question={question}
            value={value}
            onChange={(nextVal) => onChange && onChange(qId, nextVal)}
            disabled={disabled}
            showCorrectKey={showCorrectKey}
            answerKey={answerKey}
          />
        )}
        {qType === 'short_answer' && (
          <ShortAnswerRenderer
            question={question}
            value={value}
            onChange={(nextVal) => onChange && onChange(qId, nextVal)}
            disabled={disabled}
            showCorrectKey={showCorrectKey}
            answerKey={answerKey}
          />
        )}
        {(qType === 'long_answer' || qType === 'descriptive' || qType === 'subjective') && (
          <LongAnswerRenderer
            question={question}
            value={value}
            onChange={(nextVal) => onChange && onChange(qId, nextVal)}
            disabled={disabled}
            showCorrectKey={showCorrectKey}
            answerKey={answerKey}
          />
        )}
        {qType === 'matching' && (
          <MatchingRenderer
            question={question}
            value={value}
            onChange={(nextVal) => onChange && onChange(qId, nextVal)}
            disabled={disabled}
            showCorrectKey={showCorrectKey}
            answerKey={answerKey}
          />
        )}
        {qType === 'ordering' && (
          <OrderingRenderer
            question={question}
            value={value}
            onChange={(nextVal) => onChange && onChange(qId, nextVal)}
            disabled={disabled}
            showCorrectKey={showCorrectKey}
            answerKey={answerKey}
          />
        )}
        {qType === 'numerical' && (
          <NumericalRenderer
            question={question}
            value={value}
            onChange={(nextVal) => onChange && onChange(qId, nextVal)}
            disabled={disabled}
            showCorrectKey={showCorrectKey}
            answerKey={answerKey}
          />
        )}
        {qType === 'passage' && (
          <PassageRenderer
            question={question}
            value={value}
            onChange={(nextVal) => onChange && onChange(qId, nextVal)}
            disabled={disabled}
            showCorrectKey={showCorrectKey}
            answerKey={answerKey}
          />
        )}
        {qType === 'image_based' && (
          <ImageQuestionRenderer
            question={question}
            value={value}
            onChange={(nextVal) => onChange && onChange(qId, nextVal)}
            disabled={disabled}
            showCorrectKey={showCorrectKey}
            answerKey={answerKey}
          />
        )}
        {qType === 'multi_part' && (
          <MultiPartQuestionRenderer
            question={question}
            value={value}
            onChange={(nextVal) => onChange && onChange(qId, nextVal)}
            disabled={disabled}
            showCorrectKey={showCorrectKey}
            answerKey={answerKey}
          />
        )}

        {showCorrectKey && explanation && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 text-xs sm:text-sm text-slate-800">
            <strong className="text-emerald-900">Solution Explanation:</strong>{' '}
            <span className="whitespace-pre-wrap">{explanation}</span>
          </div>
        )}
      </Card>

      <FilePreviewModal isOpen={Boolean(previewFile)} onClose={() => setPreviewFile(null)} file={previewFile} />
    </>
  );
};
