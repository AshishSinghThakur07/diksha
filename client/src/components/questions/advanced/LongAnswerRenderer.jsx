// client/src/components/questions/advanced/LongAnswerRenderer.jsx
// Accessible Long Answer / Descriptive / Subjective Essay Renderer with live word-count bounds (Module 28).

import { Textarea } from '../../forms';
import { Badge } from '../../data-display';

const MAX_LONG_CHARS = 20000;

const countWords = (text = '') => {
  const clean = String(text || '').trim();
  return clean ? clean.split(/\s+/).filter(Boolean).length : 0;
};

export const LongAnswerRenderer = ({
  question,
  value = {},
  onChange,
  disabled = false,
  showCorrectKey = false,
  answerKey = null,
}) => {
  const textVal = typeof value?.textResponse === 'string' ? value.textResponse : '';
  const words = countWords(textVal);
  const minWords = question?.typeConfig?.minWordCount ?? null;
  const maxWords = question?.typeConfig?.maxWordCount ?? null;

  const overMax = maxWords !== null && words > Number(maxWords);
  const underMin = words > 0 && minWords !== null && words < Number(minWords);

  const handleChange = (e) => {
    if (disabled || !onChange) return;
    onChange({
      ...value,
      textResponse: e.target.value,
    });
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-600">
          {question?.questionType === 'descriptive'
            ? 'Descriptive Response'
            : question?.questionType === 'subjective'
              ? 'Subjective / Derivation Response'
              : 'Long Answer Response'}
        </span>
        <div className="flex items-center gap-2 text-xs">
          {(minWords !== null || maxWords !== null) && (
            <Badge variant={overMax ? 'danger' : underMin ? 'warning' : 'neutral'}>
              {minWords ? `Min ${minWords}` : ''}
              {minWords && maxWords ? ' • ' : ''}
              {maxWords ? `Max ${maxWords}` : ''} words
            </Badge>
          )}
          <span className={overMax ? 'font-semibold text-rose-600' : 'text-slate-500'}>
            {words} word(s) • {textVal.length}/{MAX_LONG_CHARS} chars
          </span>
        </div>
      </div>

      <Textarea
        rows={7}
        maxLength={MAX_LONG_CHARS}
        disabled={disabled}
        placeholder="Provide a thorough, well-structured explanation..."
        value={textVal}
        onChange={handleChange}
        error={overMax ? `Exceeds maximum allowed word count of ${maxWords} words.` : undefined}
      />

      {showCorrectKey && (answerKey?.sampleAnswer || answerKey?.rubric) && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 text-xs text-emerald-900 space-y-1">
          {answerKey.sampleAnswer && (
            <p className="whitespace-pre-wrap">
              <strong>Sample Answer:</strong> {answerKey.sampleAnswer}
            </p>
          )}
          {answerKey.rubric && (
            <p className="whitespace-pre-wrap">
              <strong>Evaluation Rubric:</strong> {answerKey.rubric}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
