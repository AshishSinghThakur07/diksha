// client/src/components/students/ListPagination.jsx
// Previous / next with the range shown ("Showing 21–40 of 87") announced politely. The server paginates; the browser never holds the whole list.
// 44 px targets; the buttons say which page they go to.

import React from 'react';
import { Button } from '../ui';
import { rangeText } from '../../utils/studentPresentation';

export const ListPagination = ({ pagination, shown, onPage, label = 'Pagination' }) => {
  if (!pagination || pagination.total <= 0) return null;
  const { page, pages } = pagination;

  return (
    <nav aria-label={label} className="mt-4 flex flex-col items-center justify-between gap-3 sm:flex-row">
      <p className="text-sm text-slate-600" role="status" aria-live="polite">{rangeText(pagination, shown)}</p>
      <div className="flex items-center gap-2">
        <Button variant="secondary" size="sm" className="min-h-[44px] px-4" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label={`Previous page${page > 1 ? `, page ${page - 1}` : ''}`}>
          Previous
        </Button>
        <span className="px-2 text-sm text-slate-700" aria-current="page">Page {page} of {pages}</span>
        <Button variant="secondary" size="sm" className="min-h-[44px] px-4" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label={`Next page${page < pages ? `, page ${page + 1}` : ''}`}>
          Next
        </Button>
      </div>
    </nav>
  );
};

export default ListPagination;
