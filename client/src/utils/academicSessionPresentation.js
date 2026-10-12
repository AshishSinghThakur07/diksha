// client/src/utils/academicSessionPresentation.js
// How academic session data is presented and how the list's filter state travels through the URL. PURE
// (no imports) so it is unit-tested in Node. Nothing here decides what a user may do — the server
// authorizes every request; these helpers only turn the server's codes into words and make URL
// parameters (which are untrusted input too) safe to use. Mirrors utils/studentPresentation.js.

// ─── status ───────────────────────────────────────────────────────────────────
// Meaning is carried by the LABEL (and the description), never by colour alone.
export const STATUS_META = Object.freeze({
  upcoming:  { label: 'Upcoming',  variant: 'info',    description: 'Has not started yet.' },
  active:    { label: 'Active',    variant: 'success', description: 'The session currently running.' },
  completed: { label: 'Completed', variant: 'default', description: 'Has run its course; cannot be reopened.' },
  archived:  { label: 'Archived',  variant: 'default', description: 'Retired. Kept for your records; read-only.' },
});

export const STATUSES = Object.freeze(Object.keys(STATUS_META));

export const statusMeta = (status) =>
  (typeof status === 'string' && Object.hasOwn(STATUS_META, status) ? STATUS_META[status] : { label: 'Unknown', variant: 'default', description: '' });

/**
 * A calendar day ("2025-06-01" or the ISO instant of its 00:00 UTC) → "1 Jun 2025". Days are stored at
 * midnight UTC, so they are formatted in UTC: formatting them in the browser's zone would show the
 * previous day west of Greenwich.
 */
export const formatDay = (value, locale = 'en-IN') => {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(locale, { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
};

export const dateRange = (session) => (session ? `${formatDay(session.startDate)} – ${formatDay(session.endDate)}` : '');

/** "Showing 1–20 of 87" — or '' when there is nothing to show. */
export const rangeText = (pagination, shown) => {
  if (!pagination || !Number.isSafeInteger(pagination.total) || pagination.total <= 0 || !Number.isSafeInteger(shown) || shown <= 0) return '';
  const from = (pagination.page - 1) * pagination.limit + 1;
  return `Showing ${from}–${from + shown - 1} of ${pagination.total}`;
};

// ─── list filters ↔ URL ───────────────────────────────────────────────────────
export const PAGE_SIZE = 20;

export const SORT_OPTIONS = Object.freeze([
  { value: '-startDate', label: 'Newest start date' },
  { value: 'startDate', label: 'Oldest start date' },
  { value: 'name', label: 'Name (A–Z)' },
  { value: '-name', label: 'Name (Z–A)' },
  { value: 'sessionCode', label: 'Code ↑' },
  { value: '-sessionCode', label: 'Code ↓' },
]);

export const DEFAULT_FILTERS = Object.freeze({ search: '', status: '', branch: '', current: '', sort: '-startDate', page: 1 });

const OBJECT_ID = /^[a-f\d]{24}$/i;

/**
 * URL parameters are untrusted input: anything unexpected falls back to the default instead of erroring
 * or being sent on.
 * @param {URLSearchParams|{ get: (k: string) => string|null }} params
 */
export const readFilters = (params) => {
  const get = (k) => (params && typeof params.get === 'function' ? params.get(k) : null);
  const status = get('status');
  const sort = get('sort');
  const branch = get('branch');
  const current = get('current');
  const page = parseInt(get('page'), 10);
  return {
    search: (get('search') || '').slice(0, 100),
    status: STATUSES.includes(status) ? status : '',
    branch: OBJECT_ID.test(branch || '') ? branch : '',
    current: current === 'true' || current === 'false' ? current : '',
    sort: SORT_OPTIONS.some((o) => o.value === sort) ? sort : DEFAULT_FILTERS.sort,
    page: Number.isSafeInteger(page) ? Math.min(100000, Math.max(1, page)) : 1,
  };
};

/** The parameters of the API request: only what is set, under the server's names. */
export const toApiParams = (filters, limit = PAGE_SIZE) => {
  const out = { limit, page: filters.page };
  if (filters.search.trim()) out.search = filters.search.trim();
  if (filters.status) out.status = filters.status;
  if (filters.branch) out.branch = filters.branch;
  if (filters.current) out.current = filters.current;
  if (filters.sort !== DEFAULT_FILTERS.sort) out.sort = filters.sort;
  return out;
};

/** The URL: only what differs from the defaults (a clean address bar, shareable links). */
export const toUrlParams = (filters) => {
  const next = new URLSearchParams();
  if (filters.search.trim()) next.set('search', filters.search.trim());
  if (filters.status) next.set('status', filters.status);
  if (filters.branch) next.set('branch', filters.branch);
  if (filters.current) next.set('current', filters.current);
  if (filters.sort !== DEFAULT_FILTERS.sort) next.set('sort', filters.sort);
  if (filters.page > 1) next.set('page', String(filters.page));
  return next;
};

/** Is the list narrowed by anything the user chose? (The sort and the page do not narrow it.) */
export const hasActiveFilters = (filters) => Boolean(filters.search.trim() || filters.status || filters.branch || filters.current);
