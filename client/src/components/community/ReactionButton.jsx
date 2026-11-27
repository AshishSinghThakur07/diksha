// client/src/components/community/ReactionButton.jsx
import React from 'react';
import { Award, Lightbulb, ThumbsUp } from 'lucide-react';
import { REACTION_META } from '../../utils/communityPresentation';

const ICONS = {
  like: ThumbsUp,
  helpful: Lightbulb,
  celebrate: Award,
};

export const ReactionButton = ({
  type,
  count = 0,
  active = false,
  disabled = false,
  onClick,
}) => {
  const meta = REACTION_META[type] || REACTION_META.like;
  const Icon = ICONS[type] || ThumbsUp;

  return (
    <button
      type="button"
      onClick={() => onClick?.(type)}
      disabled={disabled}
      aria-pressed={active}
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-primary-500 ${
        active
          ? meta.activeTone
          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-800'
      } ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
      {count > 0 && <span className="font-semibold tabular-nums">{count}</span>}
    </button>
  );
};

export default ReactionButton;
