// client/src/components/questions/advanced/NumericalRenderer.jsx
// Accessible Numerical Input Renderer displaying optional units, precision & negative flags (Module 28).

import { Input } from '../../forms';

export const NumericalRenderer = ({
  question,
  value = {},
  onChange,
  disabled = false,
  showCorrectKey = false,
  answerKey = null,
}) => {
  const numCfg = question?.typeConfig?.numerical || question?.numerical || {};
  const rawVal = value?.numericalValue !== undefined && value?.numericalValue !== null ? String(value.numericalValue) : '';
  const nk = answerKey?.numericalKey;

  const handleChange = (e) => {
    if (disabled || !onChange) return;
    onChange({
      ...value,
      numericalValue: e.target.value,
    });
  };

  return (
    <div className="space-y-2 max-w-sm">
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <Input
            label="Numerical Answer"
            type="text"
            inputMode="decimal"
            disabled={disabled}
            placeholder="e.g. 9.81"
            value={rawVal}
            onChange={handleChange}
          />
        </div>
        {numCfg.unit && (
          <span className="mb-1 rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700">
            {numCfg.unit}
          </span>
        )}
      </div>

      <p className="text-xs text-slate-500">
        {numCfg.allowNegative === false ? 'Non-negative numeric values only. ' : ''}
        {Number.isInteger(numCfg.decimalPrecision) ? `Recommended precision: ${numCfg.decimalPrecision} decimal(s).` : ''}
      </p>

      {showCorrectKey && nk && (
        <p className="text-xs text-emerald-700">
          {nk.comparisonMode === 'range'
            ? `Accepted Range: [${nk.minValue}, ${nk.maxValue}]`
            : `Expected: ${nk.exactValue}${nk.tolerance ? ` (± ${nk.tolerance})` : ''}`}
          {numCfg.unit ? ` ${numCfg.unit}` : ''}
        </p>
      )}
    </div>
  );
};
