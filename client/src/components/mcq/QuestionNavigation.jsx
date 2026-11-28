// client/src/components/mcq/QuestionNavigation.jsx
// Responsive, keyboard-accessible MCQ Question Palette & Prev/Next Control Panel (Module 27).

import { useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Grid } from 'lucide-react';
import { Button, Card } from '../ui';
import {
  MCQ_RESPONSE_STATUSES,
  RESPONSE_STATUS_META,
  summarizeQuestionPalette,
} from '../../utils/mcqSelectionEngine';

export const QuestionNavigation = ({
  questions = [],
  activeIndex = 0,
  responsesByQuestionId = {},
  onSelectIndex,
  onPrev,
  onNext,
  canSelectIndex = null,
  disablePrev = false,
  disableNext = false,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const tileRefs = useRef([]);

  if (!questions.length) return null;

  const { counts, items } = summarizeQuestionPalette(questions, responsesByQuestionId);

  const handleTileKeyDown = (e, idx) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      const next = (idx + 1) % items.length;
      tileRefs.current[next]?.focus();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = (idx - 1 + items.length) % items.length;
      tileRefs.current[prev]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      tileRefs.current[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      tileRefs.current[items.length - 1]?.focus();
    }
  };

  return (
    <Card className="p-4 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Grid className="w-4 h-4 text-primary-600" />
          <h4 className="text-sm font-semibold text-slate-900">Question Palette</h4>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="lg:hidden inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700"
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? (
            <>
              Hide <ChevronUp className="w-3.5 h-3.5" />
            </>
          ) : (
            <>
              Show ({counts.answered + counts.answeredAndMarked}/{counts.total}) <ChevronDown className="w-3.5 h-3.5" />
            </>
          )}
        </button>
      </div>

      {/* Responsive Grid Palette */}
      <div className={`${mobileOpen ? 'block' : 'hidden'} lg:block space-y-4`}>
        <nav aria-label="Question navigation palette" className="grid grid-cols-5 sm:grid-cols-8 lg:grid-cols-5 gap-2">
          {items.map((item) => {
            const isActive = item.index === activeIndex;
            const meta = RESPONSE_STATUS_META[item.status] || RESPONSE_STATUS_META[MCQ_RESPONSE_STATUSES.NOT_VISITED];
            const tileDisabled = typeof canSelectIndex === 'function' ? !canSelectIndex(item.index) : false;
            return (
              <button
                key={item.questionId}
                ref={(el) => {
                  tileRefs.current[item.index] = el;
                }}
                type="button"
                disabled={tileDisabled}
                aria-current={isActive ? 'step' : undefined}
                aria-label={`Question ${item.number}, ${meta.label}`}
                onClick={() => !tileDisabled && onSelectIndex && onSelectIndex(item.index)}
                onKeyDown={(e) => handleTileKeyDown(e, item.index)}
                className={`h-10 rounded-lg border text-xs font-semibold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
                  meta.tileClass
                } ${isActive ? 'ring-2 ring-slate-900 ring-offset-1' : ''} ${
                  tileDisabled ? 'opacity-40 cursor-not-allowed' : ''
                }`}
              >
                {item.number}
              </button>
            );
          })}
        </nav>

        {/* Legend & Live Counts */}
        <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-slate-100 pt-3 text-[11px] text-slate-600">
          <div className="flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-full ${RESPONSE_STATUS_META.answered.dotClass}`} />
            <span>Answered ({counts.answered})</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-full ${RESPONSE_STATUS_META.unanswered.dotClass}`} />
            <span>Unanswered ({counts.unanswered})</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-full ${RESPONSE_STATUS_META.marked_for_review.dotClass}`} />
            <span>Marked ({counts.markedForReview})</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-full ${RESPONSE_STATUS_META.answered_and_marked.dotClass}`} />
            <span>Ans + Marked ({counts.answeredAndMarked})</span>
          </div>
          <div className="flex items-center gap-1.5 col-span-2">
            <span className={`h-2.5 w-2.5 rounded-full ${RESPONSE_STATUS_META.not_visited.dotClass}`} />
            <span>Not Visited ({counts.notVisited})</span>
          </div>
        </div>
      </div>

      {/* Previous / Next Controls */}
      <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={activeIndex <= 0 || disablePrev}
          onClick={onPrev}
        >
          <ChevronLeft className="w-4 h-4 mr-1" />
          Previous
        </Button>
        <Button
          type="button"
          variant="primary"
          size="sm"
          disabled={activeIndex >= questions.length - 1 || disableNext}
          onClick={onNext}
        >
          Next
          <ChevronRight className="w-4 h-4 ml-1" />
        </Button>
      </div>
    </Card>
  );
};
