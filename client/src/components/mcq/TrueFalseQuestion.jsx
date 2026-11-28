// client/src/components/mcq/TrueFalseQuestion.jsx
// Responsive, keyboard-accessible True / False radio card component (Module 27).

import { useRef } from 'react';
import { Check, CheckCircle2, X, XCircle } from 'lucide-react';

export const TrueFalseQuestion = ({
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

  const normalizedOptions =
    options.length === 2
      ? options
      : [
          { optionId: 'opt_true', text: 'True' },
          { optionId: 'opt_false', text: 'False' },
        ];

  const handleSelect = (optionId) => {
    if (disabled || !onChange) return;
    onChange(selectedId === optionId ? [] : [optionId]);
  };

  const handleKeyDown = (e, idx) => {
    if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) {
      e.preventDefault();
      const nextIdx = idx === 0 ? 1 : 0;
      buttonRefs.current[nextIdx]?.focus();
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label={`True or False options for question ${optionLabelPrefix || questionId}`}
      className="grid grid-cols-1 sm:grid-cols-2 gap-3"
    >
      {normalizedOptions.map((opt, idx) => {
        const isSelected = selectedId === opt.optionId;
        const isCorrect = showCorrectKey && correctSet.has(opt.optionId);
        const isWrongPicked = showCorrectKey && isSelected && !isCorrect;
        const isFalseText = String(opt.text || '').toLowerCase() === 'false';

        let cardStyle = 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 text-slate-800';
        if (isCorrect) {
          cardStyle = 'border-emerald-500 bg-emerald-50/80 text-emerald-950 ring-1 ring-emerald-200';
        } else if (isWrongPicked) {
          cardStyle = 'border-rose-400 bg-rose-50/80 text-rose-950 ring-1 ring-rose-200';
        } else if (isSelected) {
          cardStyle = 'border-primary-600 bg-primary-50/70 text-primary-950 ring-1 ring-primary-200';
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
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3.5 text-left text-sm font-semibold transition-all min-h-[54px] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
              disabled ? 'cursor-default opacity-90' : 'cursor-pointer'
            } ${cardStyle}`}
          >
            <div className="flex items-center gap-3">
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full border ${
                  isSelected
                    ? 'border-primary-600 bg-primary-600 text-white'
                    : isFalseText
                      ? 'border-rose-200 bg-rose-50 text-rose-600'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-600'
                }`}
              >
                {isFalseText ? <X className="w-4 h-4" /> : <Check className="w-4 h-4" />}
              </span>
              <span>{opt.text}</span>
            </div>

            {isCorrect && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
            {isWrongPicked && <XCircle className="w-4 h-4 text-rose-600 shrink-0" />}
          </button>
        );
      })}
    </div>
  );
};
