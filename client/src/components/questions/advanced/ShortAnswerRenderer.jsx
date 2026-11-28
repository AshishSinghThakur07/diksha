// client/src/components/questions/advanced/ShortAnswerRenderer.jsx
// Accessible Short Answer Renderer with character count & optional evaluator model answer display (Module 28).

import { Textarea } from '../../forms';

const MAX_SHORT_CHARS = 2000;

export const ShortAnswerRenderer = ({
  question,
  value = {},
  onChange,
  disabled = false,
  showCorrectKey = false,
  answerKey = null,
}) => {
  const textVal = typeof value?.textResponse === 'string' ? value.textResponse : '';

  const handleChange = (e) => {
    if (disabled || !onChange) return;
    onChange({
      ...value,
      textResponse: e.target.value,
    });
  };

  return (
    <div className="space-y-2">
      <Textarea
        label="Short Answer"
        rows={3}
        maxLength={MAX_SHORT_CHARS}
        disabled={disabled}
        placeholder="Write a concise, clear answer..."
        value={textVal}
        onChange={handleChange}
      />
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>
          {question?.evaluationMethod === 'hybrid'
            ? 'Auto-checked for exact key match; reviewed manually otherwise.'
            : 'Manually graded by instructor.'}
        </span>
        <span>
          {textVal.length} / {MAX_SHORT_CHARS} chars
        </span>
      </div>

      {showCorrectKey && (answerKey?.sampleAnswer || answerKey?.rubric || answerKey?.acceptedAnswers?.length > 0) && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 text-xs text-emerald-900 space-y-1">
          {answerKey.acceptedAnswers?.length > 0 && (
            <p>
              <strong>Auto-Accepted Keywords:</strong> {answerKey.acceptedAnswers.join(' | ')}
            </p>
          )}
          {answerKey.sampleAnswer && (
            <p>
              <strong>Model Answer:</strong> {answerKey.sampleAnswer}
            </p>
          )}
          {answerKey.rubric && (
            <p>
              <strong>Rubric:</strong> {answerKey.rubric}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
