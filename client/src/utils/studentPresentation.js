// client/src/utils/studentPresentation.js
// How student data is presented and how the list's filter state travels through the URL. PURE (no imports) so it is unit-tested in Node.
// Nothing here decides what a user may do — the server authorizes every request; these helpers only turn the server's codes into words and
// make URL parameters (which are untrusted input too) safe to use.

// ─── status ───────────────────────────────────────────────────────────────────
// Meaning is carried by the LABEL (and the description), never by colour alone.
export const STATUS_META = Object.freeze({
  active:    { label: 'Active',    variant: 'success', description: 'Currently enrolled and taking part normally.' },
  inactive:  { label: 'Inactive',  variant: 'default', description: 'Enrolled but temporarily inactive.' },
  suspended: { label: 'Suspended', variant: 'warning', description: 'Participation is restricted according to institute policy.' },
  completed: { label: 'Completed', variant: 'info',    description: 'Finished their studies; the enrollment has ended.' },
  withdrawn: { label: 'Withdrawn', variant: 'error',   description: 'Left before completing; the enrollment has ended.' },
});

export const STATUSES = Object.freeze(Object.keys(STATUS_META));

export const statusMeta = (status) =>
  (typeof status === 'string' && Object.hasOwn(STATUS_META, status) ? STATUS_META[status] : { label: 'Unknown', variant: 'default', description: '' });

// ─── names and dates ──────────────────────────────────────────────────────────
export const fullName = (student) =>
  [student && student.firstName, student && student.middleName, student && student.lastName].filter((p) => typeof p === 'string' && p.trim() !== '').join(' ');

/** Initials for an avatar-less row, e.g. "Ravi Kumar Sharma" → "RS". Letters only; never more than two. */
export const initials = (student) => {
  const first = (student && student.firstName) || '';
  const last = (student && (student.lastName || student.middleName)) || '';
  return [first, last].map((p) => Array.from(String(p).trim())[0] || '').join('').toUpperCase();
};

/**
 * A calendar day ("2026-06-15" or the ISO instant of its 00:00 UTC) → "15 Jun 2026". Days are stored at midnight UTC, so they are
 * formatted in UTC: formatting them in the browser's zone would show the previous day west of Greenwich.
 */
export const formatDay = (value, locale = 'en-IN') => {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(locale, { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
};

/** "Showing 21–40 of 87" — or '' when there is nothing to show. */
export const rangeText = (pagination, shown) => {
  if (!pagination || !Number.isSafeInteger(pagination.total) || pagination.total <= 0 || !Number.isSafeInteger(shown) || shown <= 0) return '';
  const from = (pagination.page - 1) * pagination.limit + 1;
  return `Showing ${from}–${from + shown - 1} of ${pagination.total}`;
};

// ─── where a student lives in the app ─────────────────────────────────────────
const STUDENT_ID = /^[a-f\d]{24}$/i;

/**
 * The page of one student. The id is the ONLY thing put in the URL (never a name, number or contact); anything that is not a 24-hex id gets no link
 * at all rather than a path built from arbitrary text.
 */
export const studentPath = (id) => (typeof id === 'string' && STUDENT_ID.test(id) ? `/dashboard/students/${id}` : null);
export const studentEditPath = (id) => (studentPath(id) ? `${studentPath(id)}/edit` : null);

// ─── list filters ↔ URL ───────────────────────────────────────────────────────
export const PAGE_SIZE = 20;

export const SORT_OPTIONS = Object.freeze([
  { value: '-admissionDate', label: 'Newest admission' },
  { value: 'admissionDate', label: 'Oldest admission' },
  { value: 'name', label: 'Name (A–Z)' },
  { value: '-name', label: 'Name (Z–A)' },
  { value: 'admissionNumber', label: 'Admission number ↑' },
  { value: '-admissionNumber', label: 'Admission number ↓' },
]);

export const ARCHIVED_OPTIONS = Object.freeze([
  { value: 'exclude', label: 'Current students' },
  { value: 'include', label: 'Current and archived' },
  { value: 'only', label: 'Archived only' },
]);

export const DEFAULT_FILTERS = Object.freeze({ search: '', status: '', branch: '', from: '', to: '', archived: 'exclude', sort: '-admissionDate', page: 1 });

const OBJECT_ID = /^[a-f\d]{24}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (v) => typeof v === 'string' && DAY.test(v) && !Number.isNaN(new Date(`${v}T00:00:00Z`).getTime()) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);

/**
 * URL parameters are untrusted input: anything unexpected falls back to the default instead of erroring or being sent on.
 *
 * The SEARCH TEXT is deliberately NOT read from (or written to) the URL: what a user types there is usually a student's name, and personal
 * information must not end up in the address bar, the browser history or a link that is shared. The page keeps it in memory only and adds it to
 * the filters itself; the other filters (status, branch, dates, sort, page) carry no personal data and live in the URL.
 * @param {URLSearchParams|{ get: (k: string) => string|null }} params
 */
export const readFilters = (params) => {
  const get = (k) => (params && typeof params.get === 'function' ? params.get(k) : null);
  const status = get('status');
  const sort = get('sort');
  const archived = get('archived');
  const branch = get('branch');
  const from = get('from');
  const to = get('to');
  const page = parseInt(get('page'), 10);
  return {
    search: '',
    status: STATUSES.includes(status) ? status : '',
    branch: OBJECT_ID.test(branch || '') ? branch : '',
    from: isDay(from) ? from : '',
    to: isDay(to) ? to : '',
    archived: ARCHIVED_OPTIONS.some((o) => o.value === archived) ? archived : 'exclude',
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
  if (filters.from) out.admittedFrom = filters.from;
  if (filters.to) out.admittedTo = filters.to;
  if (filters.archived !== 'exclude') out.archived = filters.archived;
  if (filters.sort !== DEFAULT_FILTERS.sort) out.sort = filters.sort;
  return out;
};

/** The URL: only what differs from the defaults (a clean address bar, shareable links). Never the search text (see readFilters). */
export const toUrlParams = (filters) => {
  const next = new URLSearchParams();
  if (filters.status) next.set('status', filters.status);
  if (filters.branch) next.set('branch', filters.branch);
  if (filters.from) next.set('from', filters.from);
  if (filters.to) next.set('to', filters.to);
  if (filters.archived !== 'exclude') next.set('archived', filters.archived);
  if (filters.sort !== DEFAULT_FILTERS.sort) next.set('sort', filters.sort);
  if (filters.page > 1) next.set('page', String(filters.page));
  return next;
};

/** Is the list narrowed by anything the user chose? (The sort and the page do not narrow it.) */
export const hasActiveFilters = (filters) =>
  Boolean(filters.search.trim() || filters.status || filters.branch || filters.from || filters.to || filters.archived !== 'exclude');

/** Which filters are in effect, in words — for the "no results" message and screen readers. */
export const describeFilters = (filters, { branchName } = {}) => {
  const parts = [];
  if (filters.search.trim()) parts.push(`matching "${filters.search.trim()}"`);
  if (filters.status) parts.push(`status ${statusMeta(filters.status).label.toLowerCase()}`);
  if (filters.branch) parts.push(`in ${branchName || 'the chosen branch'}`);
  if (filters.from && filters.to) parts.push(`admitted ${formatDay(filters.from)} to ${formatDay(filters.to)}`);
  else if (filters.from) parts.push(`admitted since ${formatDay(filters.from)}`);
  else if (filters.to) parts.push(`admitted up to ${formatDay(filters.to)}`);
  if (filters.archived === 'only') parts.push('archived only');
  if (filters.archived === 'include') parts.push('including archived');
  return parts.join(', ');
};
