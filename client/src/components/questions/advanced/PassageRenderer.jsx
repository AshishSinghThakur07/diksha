// client/src/components/questions/advanced/PassageRenderer.jsx
// Comprehension Passage Container rendering reading material & typed nested sub-questions (Module 28).

import { BookOpen } from 'lucide-react';
import { Card } from '../../ui';
import { Badge } from '../../data-display';
import { SingleChoiceQuestion } from '../../mcq/SingleChoiceQuestion';
import { MultipleChoiceQuestion } from '../../mcq/MultipleChoiceQuestion';
import { TrueFalseQuestion } from '../../mcq/TrueFalseQuestion';
import { FillBlankRenderer } from './FillBlankRenderer';
import { NumericalRenderer } from './NumericalRenderer';
import { ShortAnswerRenderer } from './ShortAnswerRenderer';
import { LongAnswerRenderer } from './LongAnswerRenderer';

export const PassageRenderer = ({
  question,
  value = {},
  onChange,
  disabled = false,
  showCorrectKey = false,
  answerKey = null,
}) => {
  const passage = question?.typeConfig?.passage || {};
  const subQuestions = Array.isArray(question?.typeConfig?.subQuestions) ? question.typeConfig.subQuestions : [];
  const subResponses = value?.subResponses && typeof value.subResponses === 'object' ? value.subResponses : {};
  const subKeys = new Map((answerKey?.subQuestionKeys || []).map((k) => [String(k.subId), k]));

  const updateSub = (subId, nextSubValue) => {
    if (disabled || !onChange) return;
    onChange({
      ...value,
      subResponses: {
        ...subResponses,
        [subId]: nextSubValue,
      },
    });
  };

  return (
    <div className="space-y-4">
      <Card className="p-4 sm:p-5 bg-amber-50/30 border-amber-200 space-y-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-amber-950">
          <BookOpen className="w-4 h-4 text-amber-700" />
          <span>{passage.title || 'Reading Comprehension Passage'}</span>
        </div>
        <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">{passage.passageText}</p>
      </Card>

      <div className="space-y-3">
        {subQuestions.map((sq, idx) => {
          const sid = String(sq.subId);
          const subVal = subResponses[sid] || {};
          const subKey = subKeys.get(sid) || null;

          return (
            <Card key={sid} className="p-4 space-y-3 border-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900">
                  {sq.label || `Sub-Question ${idx + 1}`}
                </span>
                <Badge variant="neutral">
                  +{sq.marks} {sq.negativeMarks > 0 ? `/ -${sq.negativeMarks}` : ''} marks
                </Badge>
              </div>
              <p className="text-sm font-medium text-slate-900 whitespace-pre-wrap">{sq.questionText}</p>

              {sq.questionType === 'single_choice' && (
                <SingleChoiceQuestion
                  questionId={sid}
                  options={sq.options || []}
                  selectedOptionIds={subVal.selectedOptionIds || []}
                  onChange={(ids) => updateSub(sid, { selectedOptionIds: ids })}
                  disabled={disabled}
                  showCorrectKey={showCorrectKey}
                  correctOptionIds={subKey?.correctOptionIds || []}
                />
              )}
              {sq.questionType === 'multiple_choice' && (
                <MultipleChoiceQuestion
                  questionId={sid}
                  options={sq.options || []}
                  selectedOptionIds={subVal.selectedOptionIds || []}
                  onChange={(ids) => updateSub(sid, { selectedOptionIds: ids })}
                  disabled={disabled}
                  partialMarkingAllowed={Boolean(sq.partialMarkingAllowed)}
                  showCorrectKey={showCorrectKey}
                  correctOptionIds={subKey?.correctOptionIds || []}
                />
              )}
              {sq.questionType === 'true_false' && (
                <TrueFalseQuestion
                  questionId={sid}
                  options={sq.options || []}
                  selectedOptionIds={subVal.selectedOptionIds || []}
                  onChange={(ids) => updateSub(sid, { selectedOptionIds: ids })}
                  disabled={disabled}
                  showCorrectKey={showCorrectKey}
                  correctOptionIds={subKey?.correctOptionIds || []}
                />
              )}
              {sq.questionType === 'fill_blank' && (
                <FillBlankRenderer
                  question={{ ...sq, typeConfig: { blanks: sq.blanks || [] } }}
                  value={subVal}
                  onChange={(v) => updateSub(sid, v)}
                  disabled={disabled}
                  showCorrectKey={showCorrectKey}
                  answerKey={subKey}
                />
              )}
              {sq.questionType === 'numerical' && (
                <NumericalRenderer
                  question={sq}
                  value={subVal}
                  onChange={(v) => updateSub(sid, v)}
                  disabled={disabled}
                  showCorrectKey={showCorrectKey}
                  answerKey={subKey ? { numericalKey: subKey.numericalKey } : null}
                />
              )}
              {sq.questionType === 'short_answer' && (
                <ShortAnswerRenderer
                  question={sq}
                  value={subVal}
                  onChange={(v) => updateSub(sid, v)}
                  disabled={disabled}
                  showCorrectKey={showCorrectKey}
                  answerKey={subKey}
                />
              )}
              {sq.questionType === 'descriptive' && (
                <LongAnswerRenderer
                  question={sq}
                  value={subVal}
                  onChange={(v) => updateSub(sid, v)}
                  disabled={disabled}
                  showCorrectKey={showCorrectKey}
                  answerKey={subKey}
                />
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
};
