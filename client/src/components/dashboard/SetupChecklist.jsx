// client/src/components/dashboard/SetupChecklist.jsx
// The setup checklist, as the server derived it from persisted data. This component only DISPLAYS it: it never marks anything
// complete, keeps no "done" state of its own, and so shows the same thing after every refresh and on every device.
//
//   • progress bar: role="progressbar" with the same words as the visible caption ("2 of 3 steps complete") as its value text
//   • each item: status in TEXT (visually hidden "Complete:" / "To do:" for screen readers) plus an icon — never colour alone
//   • an incomplete item with an action shows a real link; one that cannot be done yet says so and why (no link, no dead button)

import React, { useId } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '../data-display';
import { checklistSummary, safePath } from '../../utils/dashboardPresentation';

const Done = () => (
  <svg className="h-5 w-5 shrink-0 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
);

const Todo = () => (
  <svg className="h-5 w-5 shrink-0 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
    <circle cx="12" cy="12" r="9" strokeWidth={2} />
  </svg>
);

export const SetupChecklist = ({ checklist }) => {
  const labelId = useId();
  if (!checklist || !Array.isArray(checklist.items)) return null;
  const { items, progress } = checklist;
  const summary = checklistSummary(progress);

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <p id={labelId} className="text-sm font-medium text-slate-800">{summary}</p>
        <p className="text-sm text-slate-600" aria-hidden="true">{progress.percent}%</p>
      </div>
      <div
        role="progressbar"
        aria-labelledby={labelId}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.percent}
        aria-valuetext={summary}
        className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100"
      >
        <div className="h-full rounded-full bg-primary-600 transition-all duration-300" style={{ width: `${progress.percent}%` }} />
      </div>

      <ol className="mt-4 space-y-3">
        {items.map((item) => {
          const complete = item.status === 'complete';
          return (
            <li key={item.key} className="flex items-start gap-3">
              {complete ? <Done /> : <Todo />}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-900">
                  <span className="sr-only">{complete ? 'Complete: ' : 'To do: '}</span>
                  {item.title}
                  {complete && <Badge variant="success" size="sm" className="ml-2 align-middle">Done</Badge>}
                </p>
                <p className="text-sm text-slate-600">{item.description}</p>
                {complete && item.evidence && <p className="mt-0.5 text-xs text-slate-600">{item.evidence}</p>}
                {!complete && item.action && safePath(item.action.to) && (
                  <Link
                    to={safePath(item.action.to)}
                    className="mt-1.5 inline-flex min-h-[32px] items-center rounded-md text-sm font-medium text-primary-700 underline underline-offset-2 hover:no-underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                  >
                    {item.action.label}
                    <span className="sr-only">: {item.title}</span>
                  </Link>
                )}
                {!complete && !item.action && item.unavailableReason && <p className="mt-1 text-xs font-medium text-slate-600">{item.unavailableReason}</p>}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
};

export default SetupChecklist;
