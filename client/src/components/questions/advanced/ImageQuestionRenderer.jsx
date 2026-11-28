// client/src/components/questions/advanced/ImageQuestionRenderer.jsx
// Safe Module 21 Image Viewer with Hotspot Callout Overlays & Polymorphic Interaction Sub-Renderer (Module 28).

import { useEffect, useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { fetchFilePreviewSource } from '../../../services/questionBankService';
import { SingleChoiceQuestion } from '../../mcq/SingleChoiceQuestion';
import { MultipleChoiceQuestion } from '../../mcq/MultipleChoiceQuestion';
import { FillBlankRenderer } from './FillBlankRenderer';
import { NumericalRenderer } from './NumericalRenderer';
import { ShortAnswerRenderer } from './ShortAnswerRenderer';
import { LongAnswerRenderer } from './LongAnswerRenderer';

export const ImageQuestionRenderer = ({
  question,
  value = {},
  onChange,
  disabled = false,
  showCorrectKey = false,
  answerKey = null,
}) => {
  const imageCfg = question?.typeConfig?.imageQuestion || {};
  const mode = imageCfg.interactionMode || 'single_choice';
  const primaryFileId = question?.attachments?.[0]?.id || question?.attachmentFileIds?.[0] || null;

  const [imgSrc, setImgSrc] = useState('');
  const [imgLoading, setImgLoading] = useState(false);

  useEffect(() => {
    let active = true;
    let revokeFn = null;
    if (!primaryFileId) {
      setImgSrc('');
      return undefined;
    }

    setImgLoading(true);
    fetchFilePreviewSource(String(primaryFileId))
      .then((res) => {
        if (!active) {
          if (res?.revoke) res.revoke();
          return;
        }
        setImgSrc(res?.url || '');
        revokeFn = res?.revoke || null;
      })
      .catch(() => {
        if (active) setImgSrc('');
      })
      .finally(() => {
        if (active) setImgLoading(false);
      });

    return () => {
      active = false;
      if (revokeFn) revokeFn();
    };
  }, [primaryFileId]);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
        {imgLoading ? (
          <div className="py-10 text-center text-xs text-slate-500">Loading secured diagram...</div>
        ) : imgSrc ? (
          <div className="relative inline-block max-w-full overflow-hidden rounded-lg border border-slate-200 bg-white">
            <img
              src={imgSrc}
              alt={imageCfg.altText || imageCfg.caption || 'Question diagram'}
              className="max-h-[340px] w-auto object-contain block"
            />
            {(imageCfg.hotspots || []).map((spot) => (
              <span
                key={spot.hotspotId}
                style={{ left: `${spot.xPercent}%`, top: `${spot.yPercent}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2 inline-flex items-center justify-center rounded-full bg-slate-900/90 px-2 py-0.5 text-[11px] font-bold text-white shadow ring-2 ring-white"
              >
                {spot.label}
              </span>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-2 py-6 justify-center text-xs text-slate-500">
            <ImageIcon className="w-4 h-4" />
            <span>Diagram image preview unavailable in offline sandbox.</span>
          </div>
        )}
        {imageCfg.caption && <p className="text-xs text-slate-600 italic">{imageCfg.caption}</p>}
      </div>

      {mode === 'single_choice' && (
        <SingleChoiceQuestion
          questionId={String(question._id || question.questionId || 'img')}
          options={question.options || []}
          selectedOptionIds={value?.selectedOptionIds || []}
          onChange={(ids) => onChange && onChange({ ...value, selectedOptionIds: ids })}
          disabled={disabled}
          showCorrectKey={showCorrectKey}
          correctOptionIds={answerKey?.correctOptionIds || []}
        />
      )}
      {mode === 'multiple_choice' && (
        <MultipleChoiceQuestion
          questionId={String(question._id || question.questionId || 'img')}
          options={question.options || []}
          selectedOptionIds={value?.selectedOptionIds || []}
          onChange={(ids) => onChange && onChange({ ...value, selectedOptionIds: ids })}
          disabled={disabled}
          partialMarkingAllowed={Boolean(question.partialMarkingAllowed)}
          showCorrectKey={showCorrectKey}
          correctOptionIds={answerKey?.correctOptionIds || []}
        />
      )}
      {mode === 'fill_blank' && (
        <FillBlankRenderer
          question={question}
          value={value}
          onChange={onChange}
          disabled={disabled}
          showCorrectKey={showCorrectKey}
          answerKey={answerKey}
        />
      )}
      {mode === 'numerical' && (
        <NumericalRenderer
          question={question}
          value={value}
          onChange={onChange}
          disabled={disabled}
          showCorrectKey={showCorrectKey}
          answerKey={answerKey}
        />
      )}
      {mode === 'short_answer' && (
        <ShortAnswerRenderer
          question={question}
          value={value}
          onChange={onChange}
          disabled={disabled}
          showCorrectKey={showCorrectKey}
          answerKey={answerKey}
        />
      )}
      {mode === 'descriptive' && (
        <LongAnswerRenderer
          question={question}
          value={value}
          onChange={onChange}
          disabled={disabled}
          showCorrectKey={showCorrectKey}
          answerKey={answerKey}
        />
      )}
    </div>
  );
};
