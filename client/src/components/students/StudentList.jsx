// client/src/components/students/StudentList.jsx
// The students of one page: a table from the "md" breakpoint up, cards on phones (a wide table is never forced onto a small screen).
//
// Only what the server sent is shown. The contact column appears only when the rows carry contact data (the server omits it for a caller
// without student.view_sensitive_fields), so a missing column can never be mistaken for "no phone".
// A name is a link only when the page supplies where it goes (`getHref`).

import React from 'react';
import { Link } from 'react-router-dom';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../data-display';
import { StudentStatusBadge } from './StudentStatusBadge';
import { formatDay } from '../../utils/studentPresentation';

const LINK = 'font-medium text-primary-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded';

const NameBlock = ({ s, getHref }) => {
  const href = getHref ? getHref(s) : null;
  return (
    <div className="min-w-0">
      {href ? <Link to={href} className={LINK}>{s.fullName}</Link> : <span className="font-medium text-slate-900">{s.fullName}</span>}
      <p className="mt-0.5 text-xs text-slate-600">
        <span className="font-mono">{s.admissionNumber}</span>
        {s.grade && <span> · {s.grade}</span>}
      </p>
    </div>
  );
};

const Contact = ({ s }) => (
  <>
    {s.phone && <span className="block">{s.phone}</span>}
    {s.email && <span className="block break-all text-slate-600">{s.email}</span>}
    {!s.phone && !s.email && <span className="text-slate-600">Not set</span>}
  </>
);

export const StudentList = ({ students, getHref = null }) => {
  const showContact = students.some((s) => Object.hasOwn(s, 'phone'));

  return (
    <>
      <div className="hidden md:block">
        <Table aria-label="Students">
          <TableHeader>
            <TableRow hover={false}>
              <TableHead>Student</TableHead>
              <TableHead>Branch</TableHead>
              {showContact && <TableHead>Contact</TableHead>}
              <TableHead>Status</TableHead>
              <TableHead>Admitted</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {students.map((s) => (
              <TableRow key={s.id}>
                <TableCell><NameBlock s={s} getHref={getHref} /></TableCell>
                <TableCell>{s.branch ? s.branch.name : '—'}</TableCell>
                {showContact && <TableCell className="text-sm"><Contact s={s} /></TableCell>}
                <TableCell><StudentStatusBadge status={s.status} archived={s.archived} /></TableCell>
                <TableCell className="whitespace-nowrap text-slate-600">{formatDay(s.admissionDate)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <ul className="space-y-3 md:hidden" aria-label="Students">
        {students.map((s) => (
          <li key={s.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-card">
            <div className="flex items-start justify-between gap-3">
              <NameBlock s={s} getHref={getHref} />
              <StudentStatusBadge status={s.status} archived={s.archived} size="sm" className="shrink-0 justify-end" />
            </div>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              <dt className="text-slate-600">Branch</dt>
              <dd className="min-w-0 break-words text-slate-900">{s.branch ? s.branch.name : '—'}</dd>
              <dt className="text-slate-600">Admitted</dt>
              <dd className="text-slate-900">{formatDay(s.admissionDate)}</dd>
              {showContact && (
                <>
                  <dt className="text-slate-600">Contact</dt>
                  <dd className="min-w-0 break-words text-slate-900"><Contact s={s} /></dd>
                </>
              )}
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
};

export default StudentList;
