// client/src/components/questions/advanced/MultiPartQuestionRenderer.jsx
// Composite Multi-Part Question Renderer displaying labeled sections & typed sub-part controls (Module 28).

import { Layers } from 'lucide-react';
import { Card } from '../../ui';
import { Badge } from '../../data-display';
import { SubQuestionField } from './SubQuestionField';

export const MultiPartQuestionRenderer = ({
  question,
  value = {},
  onChange,
  disabled = false,
  showCorrectKey = false,
  answerKey = null,
}) => {
  const parts = Array.isArray(question?.typeConfig?.subQuestions) ? question.typeConfig.subQuestions : [];
  const subResponses = value?.subResponses && typeof value.subResponses === 'object' ? value.subResponses : {};
  const subKeys = new Map((answerKey?.subQuestionKeys || []).map((k) => [String(k.subId), k]));

  const updatePart = (subId, nextPartVal) => {
    if (disabled || !onChange) return;
    onChange({
      ...value,
      subResponses: {
        ...subResponses,
        [subId]: nextPartVal,
      },
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
        <Layers className="w-4 h-4 text-primary-600" />
        <span>Complete all {parts.length} structured parts below</span>
      </div>

      {parts.map((part, idx) => {
        const sid = String(part.subId);
        return (
          <Card key={sid} className="p-4 space-y-3 border-slate-200 bg-slate-50/40">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900">
                {part.label || `Part ${String.fromCharCode(65 + idx)}`}
              </span>
              <Badge variant="neutral">
                +{part.marks} {part.negativeMarks > 0 ? `/ -${part.negativeMarks}` : ''} marks
              </Badge>
            </div>
            <p className="text-sm font-medium text-slate-900 whitespace-pre-wrap">{part.questionText}</p>
            <SubQuestionField
              subQuestion={part}
              value={subResponses[sid] || {}}
              onChange={(v) => updatePart(sid, v)}
              disabled={disabled}
              showCorrectKey={showCorrectKey}
              subKey={subKeys.get(sid) || null}
            />
          </Card>
        );
      })}
    </div>
  );
};
