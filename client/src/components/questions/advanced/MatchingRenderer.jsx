// client/src/components/questions/advanced/MatchingRenderer.jsx
// Accessible Matching Pairs UI allowing students to pair Left Prompts with Shuffled Right Items (Module 28).

import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { Select } from '../../forms';

export const MatchingRenderer = ({
  question,
  value = {},
  onChange,
  disabled = false,
  showCorrectKey = false,
  answerKey = null,
}) => {
  const leftItems = question?.typeConfig?.matching?.leftItems || [];
  const rightItems = question?.typeConfig?.matching?.rightItems || [];
  const pairs = Array.isArray(value?.matchingPairs) ? value.matchingPairs : [];
  const pairMap = new Map(pairs.map((p) => [String(p.leftId), String(p.rightId)]));
  const keyMap = new Map((answerKey?.matchingPairs || []).map((p) => [String(p.leftId), String(p.rightId)]));
  const rightTextMap = new Map(rightItems.map((r) => [String(r.itemId), r.text]));

  const handlePairChange = (leftId, rightId) => {
    if (disabled || !onChange) return;
    const nextPairs = leftItems
      .map((item) => {
        const lid = String(item.itemId);
        const target = lid === String(leftId) ? rightId : pairMap.get(lid);
        return target ? { leftId: lid, rightId: target } : null;
      })
      .filter(Boolean);

    onChange({
      ...value,
      matchingPairs: nextPairs,
    });
  };

  return (
    <div className="space-y-3" role="group" aria-label="Matching pairs selector">
      <p className="text-xs text-slate-500">
        Match each item in the left column with its corresponding option on the right.
        {question?.partialMarkingAllowed ? ' Partial marking applies per correct pair.' : ''}
      </p>

      <div className="space-y-2.5">
        {leftItems.map((left, idx) => {
          const lid = String(left.itemId);
          const selectedRightId = pairMap.get(lid) || '';
          const expectedRightId = keyMap.get(lid) || '';
          const isMatched = showCorrectKey && selectedRightId && selectedRightId === expectedRightId;

          return (
            <div
              key={lid}
              className={`grid grid-cols-1 md:grid-cols-12 gap-3 items-center rounded-xl border p-3 bg-white ${
                isMatched ? 'border-emerald-400 bg-emerald-50/40' : 'border-slate-200'
              }`}
            >
              <div className="md:col-span-5 flex items-center gap-2.5 text-sm font-medium text-slate-900">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700">
                  {idx + 1}
                </span>
                <span>{left.text}</span>
              </div>

              <div className="hidden md:flex md:col-span-1 justify-center text-slate-400">
                <ArrowRight className="w-4 h-4" />
              </div>

              <div className="md:col-span-6 space-y-1">
                <Select
                  placeholder=""
                  aria-label={`Match for ${left.text}`}
                  disabled={disabled}
                  value={selectedRightId}
                  onChange={(e) => handlePairChange(lid, e.target.value)}
                >
                  <option value="">Select match...</option>
                  {rightItems.map((right, rIdx) => (
                    <option key={right.itemId} value={right.itemId}>
                      {String.fromCharCode(65 + rIdx)}. {right.text}
                    </option>
                  ))}
                </Select>

                {showCorrectKey && expectedRightId && (
                  <div className="flex items-center gap-1 text-xs text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Expected: {rightTextMap.get(expectedRightId) || expectedRightId}</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
