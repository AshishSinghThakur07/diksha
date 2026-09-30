// client/src/components/data-display/Table.jsx
import React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const Table = ({ children, className = '', ...props }) => (
  <div className="w-full overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-card custom-scrollbar">
    <table className={twMerge('w-full text-left text-sm text-slate-600', className)} {...props}>
      {children}
    </table>
  </div>
);

export const TableHeader = ({ children, className = '', ...props }) => (
  <thead className={twMerge('bg-slate-50/80 text-xs uppercase font-semibold text-slate-500 border-b border-slate-200 select-none', className)} {...props}>
    {children}
  </thead>
);

export const TableBody = ({ children, className = '', ...props }) => (
  <tbody className={twMerge('divide-y divide-slate-100', className)} {...props}>
    {children}
  </tbody>
);

export const TableRow = ({ children, className = '', hover = true, ...props }) => (
  <tr className={twMerge(clsx('transition-colors duration-150', hover && 'hover:bg-slate-50/75', className))} {...props}>
    {children}
  </tr>
);

export const TableHead = ({ children, className = '', ...props }) => (
  <th scope="col" className={twMerge('px-4 py-3.5 tracking-wider', className)} {...props}>
    {children}
  </th>
);

export const TableCell = ({ children, className = '', ...props }) => (
  <td className={twMerge('px-4 py-3.5 align-middle text-slate-800', className)} {...props}>
    {children}
  </td>
);

Table.Header = TableHeader;
Table.Body   = TableBody;
Table.Row    = TableRow;
Table.Head   = TableHead;
Table.Cell   = TableCell;
