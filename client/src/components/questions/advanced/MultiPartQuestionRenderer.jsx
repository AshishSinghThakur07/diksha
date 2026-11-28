// client/src/components/questions/advanced/MultiPartQuestionRenderer.jsx
// Composite Multi-Part Question Renderer displaying labeled sections & typed sub-part controls (Module 28).

import { Layers } from 'lucide-react';
import { Card } from '../../ui';
import { Badge } from '../../data-display';
import { SingleChoiceQuestion } from '../../mcq/SingleChoiceQuestion';
import { MultipleChoiceQuestion } from '../../mcq/MultipleChoiceQuestion';
import { TrueFalseQuestion } from '../../mcq/TrueFalseQuestion';
import { FillBlankRenderer } from './FillBlankRenderer';
import { NumericalRenderer } from './NumericalRenderer';
import { ShortAnswerRenderer } from './ShortAnswerRenderer';
import { LongAnswerRenderer } from './LongAnswerRenderer';

export const MultiPartQuestionRenderer = ({
  question,
  value = {},
  onChange,
  disabled = false,
  showCorrectKey = false,
  answerKey = null,
}) => {
  const parts = Array.isArray(question?.typeConfig?.subQuestions) ? question.typeConfig.subQuestions : [];
  const subResponses = value?.subResponses && typeof value.subResponses === 'object' ? value.subResponses : {};
  const subKeys = new Map((answerKey?.subQuestionKeys || []).map((k) => [String(k.subId), k]));

  const updatePart = (subId, nextPartVal) => {
    if (disabled || !onChange) return;
    onChange({
      ...value,
      subResponses: {
        ...subResponses,
        [subId]: nextPartVal,
      },
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
        <Layers className="w-4 h-4 text-primary-600" />
        <span>Complete all {parts.length} structured parts below</span>
      </div>

      {parts.map((part, idx) => {
        const sid = String(part.subId);
        const subVal = subResponses[sid] || {};
        const subKey = subKeys.get(sid) || null;

        return (
          <Card key={sid} className="p-4 space-y-3 border-slate-200 bg-slate-50/40">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900">
                {part.label || `Part ${String.fromCharCode(65 + idx)}`}
              </span>
              <Badge variant="neutral">
                +{part.marks} {part.negativeMarks > 0 ? `/ -${part.negativeMarks}` : ''} marks
              </Badge>
            </div>
            <p className="text-sm font-medium text-slate-900 whitespace-pre-wrap">{part.questionText}</p>

            {part.questionType === 'single_choice' && (
              <SingleChoiceQuestion
                questionId={sid}
                options={part.options || []}
                selectedOptionIds={subVal.selectedOptionIds || []}
                onChange={(ids) => updatePart(sid, { selectedOptionIds: ids })}
                disabled={disabled}
                showCorrectKey={showCorrectKey}
                correctOptionIds={subKey?.correctOptionIds || []}
              />
            )}
            {part.questionType === 'multiple_choice' && (
              <MultipleChoiceQuestion
                questionId={sid}
                options={part.options || []}
                selectedOptionIds={subVal.selectedOptionIds || []}
                onChange={(ids) => updatePart(sid, { selectedOptionIds: ids })}
                disabled={disabled}
                partialMarkingAllowed={Boolean(part.partialMarkingAllowed)}
                showCorrectKey={showCorrectKey}
                correctOptionIds={subKey?.correctOptionIds || []}
              />
            )}
            {part.questionType === 'true_false' && (
              <TrueFalseQuestion
                questionId={sid}
                options={part.options || []}
                selectedOptionIds={subVal.selectedOptionIds || []}
                onChange={(ids) => updatePart(sid, { selectedOptionIds: ids })}
                disabled={disabled}
                showCorrectKey={showCorrectKey}
                correctOptionIds={subKey?.correctOptionIds || []}
              />
            )}
            {part.questionType === 'fill_blank' && (
              <FillBlankRenderer
                question={{ ...part, typeConfig: { blanks: part.blanks || [] } }}
                value={subVal}
                onChange={(v) => updatePart(sid, v)}
                disabled={disabled}
                showCorrectKey={showCorrectKey}
                answerKey={subKey}
              />
            )}
            {part.questionType === 'numerical' && (
              <NumericalRenderer
                question={part}
                value={subVal}
                onChange={(v) => updatePart(sid, v)}
                disabled={disabled}
                showCorrectKey={showCorrectKey}
                answerKey={subKey ? { numericalKey: subKey.numericalKey } : null}
              />
            )}
            {part.questionType === 'short_answer' && (
              <ShortAnswerRenderer
                question={part}
                value={subVal}
                onChange={(v) => updatePart(sid, v)}
                disabled={disabled}
                showCorrectKey={showCorrectKey}
                answerKey={subKey}
              />
            )}
            {part.questionType === 'descriptive' && (
              <LongAnswerRenderer
                question={part}
                value={subVal}
                onChange={(v) => updatePart(sid, v)}
                disabled={disabled}
                showCorrectKey={showCorrectKey}
                answerKey={subKey}
              />
            )}
          </Card>
        );
      })}
    </div>
  );
};
