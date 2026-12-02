// client/src/components/data-display/Table.jsx
import React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const Table = ({ children, className = '', ...props }) => (
  <div className="custom-scrollbar w-full max-w-full overflow-x-auto overscroll-x-contain rounded-xl border border-line bg-surface shadow-card">
    <table className={twMerge('w-full text-left text-sm text-slate-600', className)} {...props}>
      {children}
    </table>
  </div>
);

export const TableHeader = ({ children, className = '', ...props }) => (
  <thead className={twMerge('select-none border-b border-line bg-canvas text-xs font-semibold text-muted', className)} {...props}>
    {children}
  </thead>
);

export const TableBody = ({ children, className = '', ...props }) => (
  <tbody className={twMerge('divide-y divide-slate-100', className)} {...props}>
    {children}
  </tbody>
);

export const TableRow = ({ children, className = '', hover = true, ...props }) => (
  <tr className={twMerge(clsx('transition-colors duration-150 focus-within:bg-canvas', hover && 'hover:bg-canvas', className))} {...props}>
    {children}
  </tr>
);

export const TableHead = ({ children, className = '', ...props }) => (
  <th scope="col" className={twMerge('whitespace-nowrap px-4 py-3.5', className)} {...props}>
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
