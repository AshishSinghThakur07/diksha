// client/src/components/questions/advanced/OrderingRenderer.jsx
// Keyboard-accessible Sequencing / Ordering Renderer supporting Move Up/Down controls (Module 28).

import { ArrowDown, ArrowUp, RotateCcw } from 'lucide-react';
import { Button } from '../../ui';

export const OrderingRenderer = ({
  question,
  value = {},
  onChange,
  disabled = false,
  showCorrectKey = false,
  answerKey = null,
}) => {
  const deliveredItems = question?.typeConfig?.ordering?.items || [];
  const itemById = new Map(deliveredItems.map((item) => [String(item.itemId), item]));

  const currentOrderIds =
    Array.isArray(value?.orderedIds) && value.orderedIds.length === deliveredItems.length
      ? value.orderedIds.map(String)
      : deliveredItems.map((i) => String(i.itemId));

  const moveItem = (fromIdx, toIdx) => {
    if (disabled || !onChange) return;
    if (toIdx < 0 || toIdx >= currentOrderIds.length) return;
    const next = [...currentOrderIds];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    onChange({
      ...value,
      orderedIds: next,
    });
  };

  const handleReset = () => {
    if (disabled || !onChange) return;
    onChange({
      ...value,
      orderedIds: [],
    });
  };

  const expectedOrder = Array.isArray(answerKey?.correctOrderIds) ? answerKey.correctOrderIds.map(String) : [];

  return (
    <div className="space-y-3" role="group" aria-label="Ordering sequence controls">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>
          Arrange items in the correct top-to-bottom sequence.
          {question?.partialMarkingAllowed ? ' Partial credit per exact position.' : ''}
        </span>
        {!disabled && (
          <Button type="button" variant="ghost" size="sm" onClick={handleReset}>
            <RotateCcw className="w-3.5 h-3.5 mr-1" />
            Clear Order
          </Button>
        )}
      </div>

      <div className="space-y-2">
        {currentOrderIds.map((id, idx) => {
          const item = itemById.get(id);
          if (!item) return null;
          const isExactPos = showCorrectKey && expectedOrder[idx] === id;

          return (
            <div
              key={id}
              className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 bg-white ${
                isExactPos ? 'border-emerald-400 bg-emerald-50/40' : 'border-slate-200'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-900 text-xs font-semibold text-white">
                  {idx + 1}
                </span>
                <span className="text-sm text-slate-900 break-words">{item.text}</span>
              </div>

              {!disabled && (
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    aria-label={`Move ${item.text} up`}
                    disabled={idx === 0}
                    onClick={() => moveItem(idx, idx - 1)}
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    aria-label={`Move ${item.text} down`}
                    disabled={idx === currentOrderIds.length - 1}
                    onClick={() => moveItem(idx, idx + 1)}
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </Button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {showCorrectKey && expectedOrder.length > 0 && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 text-xs text-emerald-900">
          <strong>Correct Sequence:</strong>{' '}
          {expectedOrder.map((id, idx) => `${idx + 1}) ${itemById.get(id)?.text || id}`).join('  ->  ')}
        </div>
      )}
    </div>
  );
};
