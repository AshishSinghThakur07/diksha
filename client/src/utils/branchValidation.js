// client/src/utils/branchValidation.js
// Client-side mirror of server/src/validators/branch.validator.js.
//
// UX ONLY: it gives instant feedback and normalizes input the same way the server does. The server
// re-validates everything; a request that passes here can still be rejected there. A parity test
// (tests/unit/branch.validation.parity.test.js) keeps the two rule sets from drifting apart.

export const BRANCH_CODE_REGEX = /^[A-Z0-9](?:[A-Z0-9-]{0,8}[A-Z0-9])?$/;
export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PHONE_REGEX = /^[6-9]\d{9}$/;
export const PINCODE_REGEX = /^\d{6}$/;

export const MESSAGES = {
  name: 'Branch name must be 2–200 characters.',
  code: 'Branch code must be 1–10 characters: letters or digits, with hyphens allowed inside.',
  slug: 'Slug may contain lowercase letters, numbers and single hyphens (max 80 characters).',
  phone: 'Enter a valid 10-digit Indian mobile number.',
  email: 'Enter a valid email address.',
  pincode: 'PIN code must be exactly 6 digits.',
};

/** "+91 98765-43210", "098765 43210", "919876543210" → "9876543210" (validated afterwards). */
export const normalizePhone = (value) => {
  let s = String(value ?? '').trim().replace(/[\s\-().]/g, '');
  if (s.startsWith('+91')) s = s.slice(3);
  else if (/^91\d{10}$/.test(s)) s = s.slice(2);
  else if (/^0\d{10}$/.test(s)) s = s.slice(1);
  return s;
};

/** Unicode-safe URL slug. "Lucknow — Main Branch!" → "lucknow-main-branch". */
export const slugify = (value) =>
  String(value ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');

export const EMPTY_BRANCH_FORM = Object.freeze({
  name: '',
  code: '',
  slug: '',
  description: '',
  phone: '',
  email: '',
  contactName: '',
  contactPhone: '',
  line1: '',
  line2: '',
  city: '',
  state: '',
  pincode: '',
  country: 'India',
});

const str = (v) => (typeof v === 'string' ? v.trim() : '');

/**
 * Normalize the way the server does (trim, upper/lower-case, phone digits).
 * @returns {typeof EMPTY_BRANCH_FORM}
 */
export const normalizeBranchValues = (values) => ({
  name: str(values.name),
  code: str(values.code).toUpperCase(),
  slug: str(values.slug).toLowerCase(),
  description: str(values.description),
  phone: normalizePhone(values.phone),
  email: str(values.email).toLowerCase(),
  contactName: str(values.contactName),
  contactPhone: normalizePhone(values.contactPhone),
  line1: str(values.line1),
  line2: str(values.line2),
  city: str(values.city),
  state: str(values.state),
  pincode: str(values.pincode),
  country: str(values.country),
});

const tooLong = (label, max) => `${label} cannot exceed ${max} characters.`;

/**
 * @param {Partial<typeof EMPTY_BRANCH_FORM>} rawValues
 * @returns {{ errors: Record<string,string>, values: typeof EMPTY_BRANCH_FORM, isValid: boolean }}
 */
export const validateBranchValues = (rawValues) => {
  const v = normalizeBranchValues(rawValues);
  const errors = {};

  if (v.name.length < 2 || v.name.length > 200) errors.name = MESSAGES.name;
  if (!BRANCH_CODE_REGEX.test(v.code)) errors.code = MESSAGES.code;
  // An empty slug is fine on create (the server derives it from the name)
  if (v.slug && (v.slug.length > 80 || !SLUG_REGEX.test(v.slug))) errors.slug = MESSAGES.slug;
  if (v.description.length > 1000) errors.description = tooLong('Description', 1000);
  if (v.phone && !PHONE_REGEX.test(v.phone)) errors.phone = MESSAGES.phone;
  if (v.email && (v.email.length > 254 || !EMAIL_REGEX.test(v.email))) errors.email = MESSAGES.email;
  if (v.contactName.length > 100) errors.contactName = tooLong('Contact person name', 100);
  if (v.contactPhone && !PHONE_REGEX.test(v.contactPhone)) errors.contactPhone = MESSAGES.phone;
  if (v.line1.length > 200) errors.line1 = tooLong('Address line 1', 200);
  if (v.line2.length > 200) errors.line2 = tooLong('Address line 2', 200);
  if (v.city.length > 100) errors.city = tooLong('City', 100);
  if (v.state.length > 100) errors.state = tooLong('State', 100);
  if (v.pincode && !PINCODE_REGEX.test(v.pincode)) errors.pincode = MESSAGES.pincode;
  if (v.country.length > 100) errors.country = tooLong('Country', 100);

  return { errors, values: v, isValid: Object.keys(errors).length === 0 };
};

// ─── Mapping between the flat form and the nested API payload ────────────────────

/** Server error path → form field name. */
const SERVER_PATH_TO_FIELD = {
  'contactPerson.name': 'contactName',
  'contactPerson.phone': 'contactPhone',
  'address.line1': 'line1',
  'address.line2': 'line2',
  'address.city': 'city',
  'address.state': 'state',
  'address.pincode': 'pincode',
  'address.country': 'country',
};

/** Convert the server's `errors` map ({ 'address.pincode': '…' }) into form-field errors. */
export const mapServerErrors = (serverErrors = {}) => {
  const out = {};
  for (const [path, message] of Object.entries(serverErrors)) {
    out[SERVER_PATH_TO_FIELD[path] || path] = message;
  }
  return out;
};

/** A saved branch (API DTO) → flat form values. */
export const branchToFormValues = (branch) => ({
  name: branch.name || '',
  code: branch.code || '',
  slug: branch.slug || '',
  description: branch.description || '',
  phone: branch.phone || '',
  email: branch.email || '',
  contactName: branch.contactPerson?.name || '',
  contactPhone: branch.contactPerson?.phone || '',
  line1: branch.address?.line1 || '',
  line2: branch.address?.line2 || '',
  city: branch.address?.city || '',
  state: branch.address?.state || '',
  pincode: branch.address?.pincode || '',
  country: branch.address?.country || '',
});

/** Flat (already normalized) form values → nested create payload. Empty slug is omitted. */
export const toCreatePayload = (values) => {
  const payload = {
    name: values.name,
    code: values.code,
    description: values.description,
    phone: values.phone,
    email: values.email,
    contactPerson: { name: values.contactName, phone: values.contactPhone },
    address: {
      line1: values.line1,
      line2: values.line2,
      city: values.city,
      state: values.state,
      pincode: values.pincode,
      country: values.country,
    },
  };
  if (values.slug) payload.slug = values.slug;
  return payload;
};

/**
 * Only the fields that changed (both sides normalized) → nested PATCH payload.
 * Returns null when nothing changed.
 */
export const toUpdatePayload = (initialValues, currentValues) => {
  const before = normalizeBranchValues(initialValues);
  const after = normalizeBranchValues(currentValues);
  const changed = (k) => before[k] !== after[k];

  const payload = {};
  for (const key of ['name', 'code', 'slug', 'description', 'phone', 'email']) {
    if (changed(key) && !(key === 'slug' && after.slug === '')) payload[key] = after[key];
  }

  const contact = {};
  if (changed('contactName')) contact.name = after.contactName;
  if (changed('contactPhone')) contact.phone = after.contactPhone;
  if (Object.keys(contact).length) payload.contactPerson = contact;

  const address = {};
  for (const key of ['line1', 'line2', 'city', 'state', 'pincode', 'country']) {
    if (changed(key)) address[key] = after[key];
  }
  if (Object.keys(address).length) payload.address = address;

  return Object.keys(payload).length ? payload : null;
};

export const isDirty = (initialValues, currentValues) => toUpdatePayload(initialValues, currentValues) !== null;
