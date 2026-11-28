// client/src/components/questions/advanced/FillBlankRenderer.jsx
// Accessible Single & Multi-Blank Input Renderer adhering to DIKSHA's shared response contract (Module 28).

import { Input } from '../../forms';

export const FillBlankRenderer = ({
  question,
  value = {},
  onChange,
  disabled = false,
  showCorrectKey = false,
  answerKey = null,
}) => {
  const configuredBlanks = Array.isArray(question?.typeConfig?.blanks) && question.typeConfig.blanks.length > 0
    ? question.typeConfig.blanks
    : [{
        blankId: 'blank_1',
        label: 'Your Answer',
        placeholder: 'Enter exact answer...',
      }];

  const blankResponses =
    value?.blankResponses && typeof value.blankResponses === 'object'
      ? value.blankResponses
      : { [configuredBlanks[0].blankId]: value?.textResponse || '' };

  const handleBlankChange = (blankId, nextVal) => {
    if (disabled || !onChange) return;
    const nextMap = { ...blankResponses, [blankId]: nextVal };
    onChange({
      ...value,
      blankResponses: nextMap,
      textResponse: configuredBlanks.length === 1 ? nextVal : undefined,
    });
  };

  return (
    <div className="space-y-3" role="group" aria-label="Fill in the blank inputs">
      {configuredBlanks.map((blank, idx) => {
        const blankId = blank.blankId || `blank_${idx + 1}`;
        const ansEntry = Array.isArray(answerKey?.blankAnswers)
          ? answerKey.blankAnswers.find((a) => a.blankId === blankId)
          : idx === 0 && answerKey?.acceptedAnswers
            ? { acceptedAnswers: answerKey.acceptedAnswers, caseSensitive: answerKey.caseSensitive }
            : null;

        return (
          <div key={blankId} className="space-y-1">
            <Input
              label={configuredBlanks.length > 1 ? blank.label || `Blank ${idx + 1}` : blank.label || 'Fill in the blank'}
              placeholder={blank.placeholder || 'Type your answer...'}
              maxLength={1000}
              disabled={disabled}
              value={blankResponses[blankId] || ''}
              onChange={(e) => handleBlankChange(blankId, e.target.value)}
            />
            {showCorrectKey && ansEntry?.acceptedAnswers?.length > 0 && (
              <p className="text-xs text-emerald-700">
                Accepted: <strong>{ansEntry.acceptedAnswers.join(' | ')}</strong>
                {ansEntry.caseSensitive ? ' (case-sensitive)' : ' (case-insensitive)'}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
};
