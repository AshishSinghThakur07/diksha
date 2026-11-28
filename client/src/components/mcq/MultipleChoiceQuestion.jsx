// client/src/components/mcq/MultipleChoiceQuestion.jsx
// Accessible Multi-Select MCQ checkbox group supporting partial marking hints & keyboard navigation (Module 27).

import { useRef } from 'react';
import { Check, CheckCircle2, XCircle } from 'lucide-react';

export const MultipleChoiceQuestion = ({
  questionId,
  options = [],
  selectedOptionIds = [],
  onChange,
  disabled = false,
  partialMarkingAllowed = false,
  showCorrectKey = false,
  correctOptionIds = [],
  optionLabelPrefix = '',
}) => {
  const buttonRefs = useRef([]);
  const selectedSet = new Set(selectedOptionIds);
  const correctSet = new Set(correctOptionIds);

  const handleToggle = (optionId) => {
    if (disabled || !onChange) return;
    const nextSet = new Set(selectedOptionIds);
    if (nextSet.has(optionId)) {
      nextSet.delete(optionId);
    } else {
      nextSet.add(optionId);
    }
    const ordered = options.map((o) => o.optionId).filter((id) => nextSet.has(id));
    onChange(ordered);
  };

  const handleKeyDown = (e, idx) => {
    if (!options.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      buttonRefs.current[(idx + 1) % options.length]?.focus();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      buttonRefs.current[(idx - 1 + options.length) % options.length]?.focus();
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>
          Select one or more options{partialMarkingAllowed ? ' (partial marking enabled)' : ' (all correct required)'}
        </span>
        <span className="font-medium text-slate-700">{selectedOptionIds.length} selected</span>
      </div>

      <div
        role="group"
        aria-label={`Options for multiple-choice question ${optionLabelPrefix || questionId}`}
        className="space-y-2.5"
      >
        {options.map((opt, idx) => {
          const isSelected = selectedSet.has(opt.optionId);
          const isCorrect = showCorrectKey && correctSet.has(opt.optionId);
          const isWrongPicked = showCorrectKey && isSelected && !isCorrect;
          const letter = opt.displayLabel || String.fromCharCode(65 + idx);

          let containerStyle = 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70 text-slate-800';
          if (isCorrect) {
            containerStyle = 'border-emerald-500 bg-emerald-50/80 text-emerald-950 ring-1 ring-emerald-200';
          } else if (isWrongPicked) {
            containerStyle = 'border-rose-400 bg-rose-50/80 text-rose-950 ring-1 ring-rose-200';
          } else if (isSelected) {
            containerStyle = 'border-primary-600 bg-primary-50/70 text-primary-950 ring-1 ring-primary-200';
          }

          return (
            <button
              key={opt.optionId}
              ref={(el) => {
                buttonRefs.current[idx] = el;
              }}
              type="button"
              role="checkbox"
              aria-checked={isSelected}
              disabled={disabled}
              onClick={() => handleToggle(opt.optionId)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              className={`w-full flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm transition-all min-h-[48px] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
                disabled ? 'cursor-default opacity-90' : 'cursor-pointer'
              } ${containerStyle}`}
            >
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <span
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-xs font-semibold transition-colors ${
                    isSelected
                      ? 'border-primary-600 bg-primary-600 text-white'
                      : 'border-slate-300 bg-white text-slate-500'
                  }`}
                >
                  {isSelected ? <Check className="w-3.5 h-3.5" /> : letter}
                </span>
                <span className="leading-relaxed break-words">{opt.text}</span>
              </div>

              {isCorrect && (
                <CheckCircle2
                  className="w-4 h-4 text-emerald-600 shrink-0"
                  aria-label={isSelected ? 'Correctly selected' : 'Missed correct option'}
                />
              )}
              {isWrongPicked && <XCircle className="w-4 h-4 text-rose-600 shrink-0" aria-label="Incorrect selection" />}
            </button>
          );
        })}
      </div>
    </div>
  );
};
