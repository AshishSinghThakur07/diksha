// client/src/utils/studentValidation.js
// Client-side mirror of server/src/validators/student.validator.js.
//
// UX ONLY: it gives instant feedback and normalizes input the same way the server does. The server re-validates everything; a request that
// passes here can still be rejected there. A parity test (tests/unit/student.validation.parity.test.js) keeps the two rule sets from drifting apart.
// PURE (no imports) so it is unit-tested in Node.

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PHONE_REGEX = /^[6-9]\d{9}$/;
export const PINCODE_REGEX = /^\d{6}$/;
export const DAY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i;
// Letters of any script, combining marks, spaces and the punctuation names use. No digits, no markup.
export const NAME_REGEX = /^[\p{L}\p{M}][\p{L}\p{M}\s'’.-]*$/u;
export const GENDERS = Object.freeze(['male', 'female', 'other']);

export const MESSAGES = {
  branchId: 'Choose a branch.',
  firstName: 'First name is required (letters only, up to 60 characters).',
  name: 'Names may contain letters, spaces, apostrophes, hyphens and dots (up to 60 characters).',
  contact: 'Provide a phone number or an email address.',
  phone: 'Enter a valid 10-digit Indian mobile number.',
  email: 'Enter a valid email address.',
  pincode: 'PIN code must be exactly 6 digits.',
  gender: 'Gender must be male, female or other.',
  dateOfBirth: 'Date of birth must be a past date after 1900.',
  admissionDate: 'Admission date must be a valid date, not in the future.',
  day: 'Enter a valid date (YYYY-MM-DD).',
};

const DAY_MS = 24 * 60 * 60 * 1000;
const EARLIEST_BIRTH = Date.UTC(1900, 0, 1);

/** "+91 98765-43210", "098765 43210", "919876543210" → "9876543210" (validated afterwards). */
export const normalizePhone = (value) => {
  let s = String(value ?? '').trim().replace(/[\s\-().]/g, '');
  if (s.startsWith('+91')) s = s.slice(3);
  else if (/^91\d{10}$/.test(s)) s = s.slice(2);
  else if (/^0\d{10}$/.test(s)) s = s.slice(1);
  return s;
};

/** A real calendar day "YYYY-MM-DD" (not "2026-02-30"), as milliseconds at 00:00 UTC; null otherwise. */
export const parseDay = (value) => {
  if (typeof value !== 'string' || !DAY_REGEX.test(value)) return null;
  const d = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(value) ? d.getTime() : null;
};

export const EMPTY_STUDENT_FORM = Object.freeze({
  branchId: '',
  firstName: '',
  middleName: '',
  lastName: '',
  dateOfBirth: '',
  gender: '',
  phone: '',
  email: '',
  line1: '',
  line2: '',
  city: '',
  state: '',
  pincode: '',
  country: 'India',
  grade: '',
  schoolName: '',
  admissionDate: '',
});

const str = (v) => (typeof v === 'string' ? v.trim() : '');

/** Normalize the way the server does (trim, lower-case e-mail, phone digits). */
export const normalizeStudentValues = (values) => ({
  branchId: str(values.branchId),
  firstName: str(values.firstName),
  middleName: str(values.middleName),
  lastName: str(values.lastName),
  dateOfBirth: str(values.dateOfBirth),
  gender: str(values.gender),
  phone: normalizePhone(values.phone),
  email: str(values.email).toLowerCase(),
  line1: str(values.line1),
  line2: str(values.line2),
  city: str(values.city),
  state: str(values.state),
  pincode: str(values.pincode),
  country: str(values.country),
  grade: str(values.grade),
  schoolName: str(values.schoolName),
  admissionDate: str(values.admissionDate),
});

const tooLong = (label, max) => `${label} cannot exceed ${max} characters.`;
const nameOk = (v, required) => (required ? v.length >= 1 : true) && v.length <= 60 && (v === '' || NAME_REGEX.test(v));

/**
 * @param {Partial<typeof EMPTY_STUDENT_FORM>} rawValues
 * @param {{ requireBranch?: boolean, now?: number }} [options]  requireBranch: false when editing (the branch cannot change); now: for tests
 * @returns {{ errors: Record<string,string>, values: typeof EMPTY_STUDENT_FORM, isValid: boolean }}
 */
export const validateStudentValues = (rawValues, { requireBranch = true, now = Date.now() } = {}) => {
  const v = normalizeStudentValues(rawValues);
  const errors = {};

  if (requireBranch && !OBJECT_ID_REGEX.test(v.branchId)) errors.branchId = MESSAGES.branchId;
  if (!nameOk(v.firstName, true)) errors.firstName = MESSAGES.firstName;
  if (!nameOk(v.middleName, false)) errors.middleName = MESSAGES.name;
  if (!nameOk(v.lastName, false)) errors.lastName = MESSAGES.name;

  if (v.dateOfBirth) {
    const day = parseDay(v.dateOfBirth);
    if (day === null) errors.dateOfBirth = MESSAGES.day;
    else if (day < EARLIEST_BIRTH || day > now) errors.dateOfBirth = MESSAGES.dateOfBirth;
  }
  if (v.gender && !GENDERS.includes(v.gender)) errors.gender = MESSAGES.gender;

  if (v.phone && !PHONE_REGEX.test(v.phone)) errors.phone = MESSAGES.phone;
  if (v.email && (v.email.length > 254 || !EMAIL_REGEX.test(v.email))) errors.email = MESSAGES.email;
  if (!v.phone && !v.email) errors.phone = MESSAGES.contact; // at least one way to reach the student

  if (v.line1.length > 200) errors.line1 = tooLong('Address line 1', 200);
  if (v.line2.length > 200) errors.line2 = tooLong('Address line 2', 200);
  if (v.city.length > 100) errors.city = tooLong('City', 100);
  if (v.state.length > 100) errors.state = tooLong('State', 100);
  if (v.pincode && !PINCODE_REGEX.test(v.pincode)) errors.pincode = MESSAGES.pincode;
  if (v.country.length > 100) errors.country = tooLong('Country', 100);
  if (v.grade.length > 50) errors.grade = tooLong('Grade', 50);
  if (v.schoolName.length > 150) errors.schoolName = tooLong('School name', 150);

  if (v.admissionDate) {
    const day = parseDay(v.admissionDate);
    if (day === null) errors.admissionDate = MESSAGES.day;
    else if (day > now + DAY_MS) errors.admissionDate = MESSAGES.admissionDate;
  }

  return { errors, values: v, isValid: Object.keys(errors).length === 0 };
};

// ─── Mapping between the flat form and the nested API payload ────────────────────
const ADDRESS_FIELDS = ['line1', 'line2', 'city', 'state', 'pincode', 'country'];

/** Server error path → form field name ("address.pincode" → "pincode"). */
export const mapServerErrors = (serverErrors = {}) => {
  const out = {};
  for (const [path, message] of Object.entries(serverErrors)) out[path.startsWith('address.') ? path.slice('address.'.length) : path] = message;
  return out;
};

/** A saved student (API DTO) → flat form values. Fields the caller may not see are simply empty. */
export const studentToFormValues = (student) => ({
  branchId: (student.branch && student.branch.id) || '',
  firstName: student.firstName || '',
  middleName: student.middleName || '',
  lastName: student.lastName || '',
  dateOfBirth: student.dateOfBirth ? String(student.dateOfBirth).slice(0, 10) : '',
  gender: student.gender || '',
  phone: student.phone || '',
  email: student.email || '',
  line1: (student.address && student.address.line1) || '',
  line2: (student.address && student.address.line2) || '',
  city: (student.address && student.address.city) || '',
  state: (student.address && student.address.state) || '',
  pincode: (student.address && student.address.pincode) || '',
  country: (student.address && student.address.country) || 'India',
  grade: student.grade || '',
  schoolName: student.schoolName || '',
  admissionDate: student.admissionDate ? String(student.admissionDate).slice(0, 10) : '',
});

/** Flat (already normalized) values → the ADMISSION payload: only what was filled in; the server decides everything else. */
export const toCreatePayload = (values) => {
  const payload = { branchId: values.branchId, firstName: values.firstName };
  for (const key of ['middleName', 'lastName', 'phone', 'email', 'grade', 'schoolName', 'dateOfBirth', 'admissionDate']) if (values[key]) payload[key] = values[key];
  if (values.gender) payload.gender = values.gender;
  const address = {};
  for (const key of ADDRESS_FIELDS) if (values[key]) address[key] = values[key];
  if (Object.keys(address).length === 1 && address.country === 'India') delete address.country; // the default country alone is not an address
  if (Object.keys(address).length) payload.address = address;
  return payload;
};

/** Only the fields that changed → the PATCH payload (a cleared date of birth / gender is null). Null when nothing changed. */
export const toUpdatePayload = (initialValues, currentValues) => {
  const before = normalizeStudentValues(initialValues);
  const after = normalizeStudentValues(currentValues);
  const payload = {};
  for (const key of ['firstName', 'middleName', 'lastName', 'phone', 'email', 'grade', 'schoolName']) if (before[key] !== after[key]) payload[key] = after[key];
  if (before.dateOfBirth !== after.dateOfBirth) payload.dateOfBirth = after.dateOfBirth || null;
  if (before.gender !== after.gender) payload.gender = after.gender || null;
  const address = {};
  for (const key of ADDRESS_FIELDS) if (before[key] !== after[key]) address[key] = after[key];
  if (Object.keys(address).length) payload.address = address;
  return Object.keys(payload).length ? payload : null;
};

export const isDirty = (initialValues, currentValues) => toUpdatePayload(initialValues, currentValues) !== null;
