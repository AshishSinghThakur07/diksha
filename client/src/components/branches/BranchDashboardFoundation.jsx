// client/src/components/branches/BranchDashboardFoundation.jsx
// Structural foundation for the future per-branch dashboard. Deliberately NO numbers: later modules
// (students, tutors, attendance, fees, exams, performance) will plug their metrics into these slots.

import React from 'react';
import { Badge } from '../data-display';

const SLOTS = ['Students', 'Tutors', 'Attendance', 'Fees', 'Exams', 'Performance'];

export const BranchDashboardFoundation = ({ branch }) => (
  <section aria-labelledby="branch-dashboard-heading" className="space-y-3">
    <div>
      <h2 id="branch-dashboard-heading" className="text-base font-semibold text-slate-900">Branch dashboard</h2>
      <p className="text-sm text-slate-500">
        {branch.name} · metrics will appear here as the matching modules are released.
      </p>
    </div>
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {SLOTS.map((slot) => (
        <li key={slot} className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-3 sm:p-4">
          <p className="text-xs font-medium text-slate-500">{slot}</p>
          <p className="mt-2">
            <Badge size="sm">Coming soon</Badge>
          </p>
        </li>
      ))}
    </ul>
  </section>
);

export default BranchDashboardFoundation;
