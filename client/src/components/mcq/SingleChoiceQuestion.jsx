// client/src/components/mcq/SingleChoiceQuestion.jsx
// Accessible, keyboard-navigable Single-Choice MCQ option group component (Module 27).

import { useRef } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';

export const SingleChoiceQuestion = ({
  questionId,
  options = [],
  selectedOptionIds = [],
  onChange,
  disabled = false,
  showCorrectKey = false,
  correctOptionIds = [],
  optionLabelPrefix = '',
}) => {
  const buttonRefs = useRef([]);
  const selectedId = selectedOptionIds[0] || null;
  const correctSet = new Set(correctOptionIds);

  const handleSelect = (optionId) => {
    if (disabled || !onChange) return;
    onChange(selectedId === optionId ? [] : [optionId]);
  };

  const handleKeyDown = (e, idx) => {
    if (!options.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      const nextIdx = (idx + 1) % options.length;
      buttonRefs.current[nextIdx]?.focus();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const prevIdx = (idx - 1 + options.length) % options.length;
      buttonRefs.current[prevIdx]?.focus();
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label={`Options for single-choice question ${optionLabelPrefix || questionId}`}
      className="space-y-2.5"
    >
      {options.map((opt, idx) => {
        const isSelected = selectedId === opt.optionId;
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
            role="radio"
            aria-checked={isSelected}
            disabled={disabled}
            onClick={() => handleSelect(opt.optionId)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`w-full flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm transition-all min-h-[48px] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
              disabled ? 'cursor-default opacity-90' : 'cursor-pointer'
            } ${containerStyle}`}
          >
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <span
                className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold transition-colors ${
                  isSelected
                    ? 'border-primary-600 bg-primary-600 text-white'
                    : 'border-slate-300 bg-white text-slate-600'
                }`}
              >
                {letter}
              </span>
              <span className="leading-relaxed break-words">{opt.text}</span>
            </div>

            {isCorrect && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-label="Correct option" />}
            {isWrongPicked && <XCircle className="w-4 h-4 text-rose-600 shrink-0" aria-label="Incorrect selection" />}
          </button>
        );
      })}
    </div>
  );
};
