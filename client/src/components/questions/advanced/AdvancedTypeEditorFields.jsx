// client/src/components/questions/advanced/AdvancedTypeEditorFields.jsx
// Type-aware authoring inputs for matching, ordering, numerical, passage, image_based & multi_part questions (Module 28).

import { Plus, Trash2 } from 'lucide-react';
import { Button } from '../../ui';
import { Input, NumberInput, Select, Switch, Textarea } from '../../forms';

const NumericalSettingsSection = ({ title, cfg, onChange }) => {
  const mode = cfg.numericalComparisonMode || 'exact_tolerance';
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
      <h4 className="text-sm font-semibold text-slate-900">{title}</h4>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Select
          label="Comparison Mode"
          placeholder=""
          value={mode}
          onChange={(e) => onChange({ ...cfg, numericalComparisonMode: e.target.value })}
        >
          <option value="exact_tolerance">Exact Value + Tolerance (±)</option>
          <option value="range">Closed Interval [Min, Max]</option>
        </Select>
        <Input
          label="Unit (optional)"
          placeholder="e.g. m/s, kg, %"
          value={cfg.numericalUnit || ''}
          onChange={(e) => onChange({ ...cfg, numericalUnit: e.target.value })}
        />
        <NumberInput
          label="Decimal Precision"
          min={0}
          max={6}
          value={cfg.numericalPrecision ?? 2}
          onChange={(e) => onChange({ ...cfg, numericalPrecision: e.target.value })}
        />
      </div>

      {mode === 'range' ? (
        <div className="grid grid-cols-2 gap-3">
          <NumberInput
            label="Minimum Accepted Value"
            step="any"
            value={cfg.numericalMinValue ?? ''}
            onChange={(e) => onChange({ ...cfg, numericalMinValue: e.target.value })}
          />
          <NumberInput
            label="Maximum Accepted Value"
            step="any"
            value={cfg.numericalMaxValue ?? ''}
            onChange={(e) => onChange({ ...cfg, numericalMaxValue: e.target.value })}
          />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <NumberInput
            label="Exact Expected Value"
            step="any"
            value={cfg.numericalExactValue ?? ''}
            onChange={(e) => onChange({ ...cfg, numericalExactValue: e.target.value })}
          />
          <NumberInput
            label="Tolerance (±)"
            step="any"
            min={0}
            value={cfg.numericalTolerance ?? 0}
            onChange={(e) => onChange({ ...cfg, numericalTolerance: e.target.value })}
          />
        </div>
      )}

      <Switch
        label="Allow Negative Responses"
        checked={cfg.numericalAllowNegative !== false}
        onChange={(e) => onChange({ ...cfg, numericalAllowNegative: e.target.checked })}
      />
    </div>
  );
};

export const AdvancedTypeEditorFields = ({
  questionType,
  advancedConfig,
  onChange,
  optionsFields = [],
  register,
  errors,
  onAppendOption,
  onRemoveOption,
  watchOptions = [],
  onToggleOptionCorrect,
}) => {
  const cfg = advancedConfig || {};

  if (questionType === 'matching') {
    const pairs = Array.isArray(cfg.matchingPairs) && cfg.matchingPairs.length ? cfg.matchingPairs : [
      { leftId: 'L1', leftText: '', rightId: 'R1', rightText: '' },
      { leftId: 'L2', leftText: '', rightId: 'R2', rightText: '' },
    ];

    const updatePair = (idx, field, val) => {
      const next = pairs.map((p, i) => (i === idx ? { ...p, [field]: val } : p));
      onChange({ ...cfg, matchingPairs: next });
    };

    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold text-slate-900">Matching Pairs Configuration</h4>
            <p className="text-xs text-slate-500">Define each left item paired with its exact right-hand match (right column shuffles on delivery).</p>
          </div>
          {pairs.length < 10 && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() =>
                onChange({
                  ...cfg,
                  matchingPairs: [...pairs, { leftId: `L${pairs.length + 1}`, leftText: '', rightId: `R${pairs.length + 1}`, rightText: '' }],
                })
              }
            >
              <Plus className="w-3.5 h-3.5 mr-1" /> Add Pair
            </Button>
          )}
        </div>

        {pairs.map((p, idx) => (
          <div key={p.leftId} className="grid grid-cols-1 sm:grid-cols-11 gap-2 items-center">
            <div className="sm:col-span-5">
              <Input
                placeholder={`Left item ${idx + 1}`}
                value={p.leftText}
                onChange={(e) => updatePair(idx, 'leftText', e.target.value)}
              />
            </div>
            <div className="sm:col-span-5">
              <Input
                placeholder={`Matching right item ${idx + 1}`}
                value={p.rightText}
                onChange={(e) => updatePair(idx, 'rightText', e.target.value)}
              />
            </div>
            <div className="sm:col-span-1 flex justify-end">
              {pairs.length > 2 && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label="Remove pair"
                  onClick={() => onChange({ ...cfg, matchingPairs: pairs.filter((_, i) => i !== idx) })}
                >
                  <Trash2 className="w-4 h-4 text-rose-500" />
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (questionType === 'ordering') {
    const items = Array.isArray(cfg.orderingItems) && cfg.orderingItems.length ? cfg.orderingItems : [
      { itemId: 'I1', text: '' },
      { itemId: 'I2', text: '' },
      { itemId: 'I3', text: '' },
    ];

    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold text-slate-900">Correct Sequence Order (Top to Bottom)</h4>
            <p className="text-xs text-slate-500">Enter items in the exact target sequence; items shuffle automatically during attempts.</p>
          </div>
          {items.length < 10 && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() =>
                onChange({ ...cfg, orderingItems: [...items, { itemId: `I${items.length + 1}`, text: '' }] })
              }
            >
              <Plus className="w-3.5 h-3.5 mr-1" /> Add Step
            </Button>
          )}
        </div>

        {items.map((item, idx) => (
          <div key={item.itemId} className="flex items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-800 text-xs font-semibold text-white">
              {idx + 1}
            </span>
            <div className="flex-1">
              <Input
                placeholder={`Sequence step ${idx + 1}`}
                value={item.text}
                onChange={(e) =>
                  onChange({
                    ...cfg,
                    orderingItems: items.map((x, i) => (i === idx ? { ...x, text: e.target.value } : x)),
                  })
                }
              />
            </div>
            {items.length > 2 && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-label="Remove step"
                onClick={() => onChange({ ...cfg, orderingItems: items.filter((_, i) => i !== idx) })}
              >
                <Trash2 className="w-4 h-4 text-rose-500" />
              </Button>
            )}
          </div>
        ))}
      </div>
    );
  }

  if (questionType === 'numerical') {
    return (
      <NumericalSettingsSection
        title="Numerical Answer Key & Tolerance"
        cfg={cfg}
        onChange={onChange}
      />
    );
  }

  if (questionType === 'passage' || questionType === 'multi_part') {
    const subParts = Array.isArray(cfg.subQuestions) && cfg.subQuestions.length ? cfg.subQuestions : [
      { subId: 'S1', questionType: 'single_choice', questionText: '', marks: 2, optionAText: '', optionBText: '', correctIdx: 0, acceptedAnswer: '', numericalExact: '' },
      ...(questionType === 'multi_part'
        ? [{ subId: 'S2', questionType: 'descriptive', questionText: '', marks: 4, optionAText: '', optionBText: '', correctIdx: 0, acceptedAnswer: '', numericalExact: '' }]
        : []),
    ];

    const updateSub = (idx, patch) => {
      onChange({
        ...cfg,
        subQuestions: subParts.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
      });
    };

    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
        {questionType === 'passage' && (
          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-slate-900">Reading Passage</h4>
            <Input
              label="Passage Title (optional)"
              placeholder="e.g. Case Study: Heat Engines"
              value={cfg.passageTitle || ''}
              onChange={(e) => onChange({ ...cfg, passageTitle: e.target.value })}
            />
            <Textarea
              label="Passage Body"
              required
              rows={4}
              placeholder="Paste the shared reading passage here (at least 10 characters)..."
              value={cfg.passageText || ''}
              onChange={(e) => onChange({ ...cfg, passageText: e.target.value })}
            />
          </div>
        )}

        <div className="flex items-center justify-between">
          <h4 className="text-sm font-semibold text-slate-900">
            {questionType === 'passage' ? 'Passage Sub-Questions' : 'Multi-Part Sub-Sections'}
          </h4>
          {subParts.length < 15 && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() =>
                onChange({
                  ...cfg,
                  subQuestions: [
                    ...subParts,
                    {
                      subId: `S${subParts.length + 1}`,
                      questionType: 'fill_blank',
                      questionText: '',
                      marks: 2,
                      optionAText: '',
                      optionBText: '',
                      correctIdx: 0,
                      acceptedAnswer: '',
                      numericalExact: '',
                    },
                  ],
                })
              }
            >
              <Plus className="w-3.5 h-3.5 mr-1" /> Add Part
            </Button>
          )}
        </div>

        {subParts.map((sp, idx) => (
          <div key={sp.subId} className="rounded-lg border border-slate-200 bg-white p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800">Part {idx + 1} ({sp.subId})</span>
              {subParts.length > (questionType === 'multi_part' ? 2 : 1) && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => onChange({ ...cfg, subQuestions: subParts.filter((_, i) => i !== idx) })}
                >
                  <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <Select
                label="Part Type"
                placeholder=""
                value={sp.questionType}
                onChange={(e) => updateSub(idx, { questionType: e.target.value })}
              >
                <option value="single_choice">Single Choice</option>
                <option value="fill_blank">Fill in the Blank</option>
                <option value="numerical">Numerical</option>
                <option value="short_answer">Short Answer</option>
                <option value="descriptive">Descriptive</option>
              </Select>
              <NumberInput
                label="Marks"
                step="0.25"
                min={0.25}
                value={sp.marks ?? 2}
                onChange={(e) => updateSub(idx, { marks: e.target.value })}
              />
            </div>

            <Input
              label="Sub-question prompt"
              value={sp.questionText}
              onChange={(e) => updateSub(idx, { questionText: e.target.value })}
            />

            {sp.questionType === 'single_choice' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <Input label="Option A" value={sp.optionAText || ''} onChange={(e) => updateSub(idx, { optionAText: e.target.value })} />
                <Input label="Option B" value={sp.optionBText || ''} onChange={(e) => updateSub(idx, { optionBText: e.target.value })} />
                <Select label="Correct Option" placeholder="" value={String(sp.correctIdx ?? 0)} onChange={(e) => updateSub(idx, { correctIdx: Number(e.target.value) })}>
                  <option value="0">Option A</option>
                  <option value="1">Option B</option>
                </Select>
              </div>
            )}
            {sp.questionType === 'fill_blank' && (
              <Input label="Accepted Answer" value={sp.acceptedAnswer || ''} onChange={(e) => updateSub(idx, { acceptedAnswer: e.target.value })} />
            )}
            {sp.questionType === 'numerical' && (
              <NumberInput label="Expected Numeric Value" step="any" value={sp.numericalExact ?? ''} onChange={(e) => updateSub(idx, { numericalExact: e.target.value })} />
            )}
          </div>
        ))}
      </div>
    );
  }

  if (questionType === 'image_based') {
    const mode = cfg.imageInteractionMode || 'single_choice';
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
        <h4 className="text-sm font-semibold text-slate-900">Image-Based Question Settings (attach image below)</h4>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Select
            label="Interaction Mode"
            placeholder=""
            value={mode}
            onChange={(e) => onChange({ ...cfg, imageInteractionMode: e.target.value })}
          >
            <option value="single_choice">Single Choice on Diagram</option>
            <option value="multiple_choice">Multiple Choice on Diagram</option>
            <option value="fill_blank">Fill in the Blank Label</option>
            <option value="numerical">Numerical Measurement</option>
            <option value="short_answer">Short Answer on Diagram</option>
            <option value="descriptive">Descriptive Observation</option>
          </Select>
          <Input
            label="Diagram Caption"
            value={cfg.imageCaption || ''}
            onChange={(e) => onChange({ ...cfg, imageCaption: e.target.value })}
          />
          <Input
            label="Accessible Alt Text"
            value={cfg.imageAltText || ''}
            onChange={(e) => onChange({ ...cfg, imageAltText: e.target.value })}
          />
        </div>

        {mode === 'numerical' && (
          <NumericalSettingsSection
            title="Diagram Numerical Answer Key & Tolerance"
            cfg={cfg}
            onChange={onChange}
          />
        )}

        {(mode === 'single_choice' || mode === 'multiple_choice') && (
          <div className="space-y-2 pt-2">
            <div className="flex justify-between items-center">
              <span className="text-xs font-medium text-slate-700">Diagram Answer Options</span>
              <Button type="button" size="sm" variant="secondary" onClick={onAppendOption}>
                <Plus className="w-3.5 h-3.5 mr-1" /> Add Option
              </Button>
            </div>
            {optionsFields.map((field, index) => (
              <div key={field.id} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(watchOptions?.[index]?.isCorrect)}
                  onChange={() => onToggleOptionCorrect(index)}
                />
                <div className="flex-1">
                  <Input
                    placeholder={`Option ${index + 1}`}
                    {...register(`options.${index}.text`)}
                    error={errors.options?.[index]?.text?.message}
                  />
                </div>
                {optionsFields.length > 2 && (
                  <Button type="button" size="sm" variant="ghost" onClick={() => onRemoveOption(index)}>
                    <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return null;
};
