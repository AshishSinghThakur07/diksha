// client/src/utils/tutorValidation.js
// Client-side mirror of server/src/validators/tutor.validator.js.
//
// UX ONLY: it gives instant feedback and normalizes input the same way the server does. The server re-validates everything; a request that
// passes here can still be rejected there.

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PHONE_REGEX = /^[6-9]\d{9}$/;
export const NAME_REGEX = /^[\p{L}\p{M}][\p{L}\p{M}\s'’.-]*$/u;
export const EMPLOYMENT_TYPES = ['full_time', 'part_time', 'contract', 'visiting'];

export const MESSAGES = {
  firstName: 'First name is required (letters only, up to 60 characters).',
  name: 'Names may contain letters, spaces, apostrophes, hyphens and dots (up to 60 characters).',
  phone: 'Enter a valid 10-digit Indian mobile number.',
  email: 'Enter a valid email address.',
};

/** "+91 98765-43210", "098765 43210", "919876543210" → "9876543210" (validated afterwards). */
export const normalizePhone = (value) => {
  let s = String(value ?? '').trim().replace(/[\s\-().]/g, '');
  if (s.startsWith('+91')) s = s.slice(3);
  else if (/^91\d{10}$/.test(s)) s = s.slice(2);
  else if (/^0\d{10}$/.test(s)) s = s.slice(1);
  return s;
};

export const EMPTY_TUTOR_FORM = Object.freeze({
  firstName: '',
  middleName: '',
  lastName: '',
  phone: '',
  email: '',
  alternatePhone: '',
  dateOfBirth: '',
  qualificationSummary: '',
  experienceYears: '',
  specialization: '',
  bio: '',
  employmentType: '',
  joiningDate: '',
  employmentEndDate: '',
  internalNotes: '',
});

const str = (v) => (typeof v === 'string' ? v.trim() : '');

/** Normalize the way the server does (trim, phone digits). */
export const normalizeTutorValues = (values) => ({
  firstName: str(values.firstName),
  middleName: str(values.middleName),
  lastName: str(values.lastName),
  phone: normalizePhone(values.phone),
  email: str(values.email).toLowerCase(),
  alternatePhone: normalizePhone(values.alternatePhone),
  dateOfBirth: str(values.dateOfBirth),
  qualificationSummary: str(values.qualificationSummary),
  experienceYears: str(values.experienceYears),
  specialization: str(values.specialization),
  bio: str(values.bio),
  employmentType: str(values.employmentType),
  joiningDate: str(values.joiningDate),
  employmentEndDate: str(values.employmentEndDate),
  internalNotes: str(values.internalNotes),
});

const tooLong = (label, max) => `${label} cannot exceed ${max} characters.`;
const nameOk = (v, required) => (required ? v.length >= 1 : true) && v.length <= 60 && (v === '' || NAME_REGEX.test(v));

/**
 * @param {Partial<typeof EMPTY_TUTOR_FORM>} rawValues
 * @returns {{ errors: Record<string,string>, values: typeof EMPTY_TUTOR_FORM, isValid: boolean }}
 */
export const validateTutorValues = (rawValues) => {
  const v = normalizeTutorValues(rawValues);
  const errors = {};

  if (!nameOk(v.firstName, true)) errors.firstName = MESSAGES.firstName;
  if (!nameOk(v.middleName, false)) errors.middleName = MESSAGES.name;
  if (!nameOk(v.lastName, false)) errors.lastName = MESSAGES.name;
  if (v.phone && !PHONE_REGEX.test(v.phone)) errors.phone = MESSAGES.phone;
  if (v.alternatePhone && !PHONE_REGEX.test(v.alternatePhone)) errors.alternatePhone = MESSAGES.phone;
  if (v.email && (v.email.length > 254 || !EMAIL_REGEX.test(v.email))) errors.email = MESSAGES.email;
  if (!v.phone && !v.email) errors.phone = 'Provide a phone number or an email address.';
  if (v.qualificationSummary.length > 300) errors.qualificationSummary = tooLong('Qualification summary', 300);
  if (v.experienceYears !== '') {
    const n = Number(v.experienceYears);
    if (!Number.isInteger(n) || n < 0 || n > 60) errors.experienceYears = 'Experience must be a whole number between 0 and 60.';
  }
  if (v.specialization.length > 150) errors.specialization = tooLong('Specialization', 150);
  if (v.bio.length > 1000) errors.bio = tooLong('Bio', 1000);
  if (v.employmentType && !EMPLOYMENT_TYPES.includes(v.employmentType)) errors.employmentType = 'Choose a valid employment type.';
  if (v.internalNotes.length > 2000) errors.internalNotes = tooLong('Internal notes', 2000);
  if (v.joiningDate && v.employmentEndDate && v.employmentEndDate < v.joiningDate) {
    errors.employmentEndDate = 'Employment end date cannot be before the joining date.';
  }

  return { errors, values: v, isValid: Object.keys(errors).length === 0 };
};

/** A saved tutor (API DTO) → flat form values. Sensitive fields are simply absent when the caller lacks the permission to see them. */
export const tutorToFormValues = (tutor) => ({
  firstName: tutor.firstName || '',
  middleName: tutor.middleName || '',
  lastName: tutor.lastName || '',
  phone: tutor.phone || '',
  email: tutor.email || '',
  alternatePhone: tutor.alternatePhone || '',
  dateOfBirth: (tutor.dateOfBirth || '').slice(0, 10),
  qualificationSummary: tutor.qualificationSummary || '',
  experienceYears: tutor.experienceYears === null || tutor.experienceYears === undefined ? '' : String(tutor.experienceYears),
  specialization: tutor.specialization || '',
  bio: tutor.bio || '',
  employmentType: tutor.employmentType || '',
  joiningDate: (tutor.joiningDate || '').slice(0, 10),
  employmentEndDate: (tutor.employmentEndDate || '').slice(0, 10),
  internalNotes: tutor.internalNotes || '',
});

/** Flat (already normalized) form values → the create payload. Empty optional fields are omitted. */
export const toCreatePayload = (values, branchIds) => {
  const payload = { firstName: values.firstName };
  const optional = ['middleName', 'lastName', 'phone', 'email', 'alternatePhone', 'qualificationSummary', 'specialization', 'bio'];
  for (const key of optional) if (values[key]) payload[key] = values[key];
  if (values.dateOfBirth) payload.dateOfBirth = values.dateOfBirth;
  if (values.experienceYears !== '') payload.experienceYears = Number(values.experienceYears);
  if (values.employmentType) payload.employmentType = values.employmentType;
  if (values.joiningDate) payload.joiningDate = values.joiningDate;
  if (values.employmentEndDate) payload.employmentEndDate = values.employmentEndDate;
  if (branchIds && branchIds.length) payload.branchIds = branchIds;
  return payload;
};

const FIELDS = [
  'firstName', 'middleName', 'lastName', 'phone', 'email', 'alternatePhone', 'dateOfBirth',
  'qualificationSummary', 'experienceYears', 'specialization', 'bio', 'employmentType',
  'joiningDate', 'employmentEndDate', 'internalNotes',
];

/** Only the fields that changed → the update payload. `null` clears a nullable field. Returns null when nothing changed. */
export const toUpdatePayload = (initialValues, currentValues, { sensitive = true } = {}) => {
  const before = normalizeTutorValues(initialValues);
  const after = normalizeTutorValues(currentValues);
  const payload = {};
  for (const key of FIELDS) {
    if (before[key] === after[key]) continue;
    if (key === 'experienceYears') {
      payload.experienceYears = after.experienceYears === '' ? null : Number(after.experienceYears);
    } else if (key === 'dateOfBirth' || key === 'joiningDate' || key === 'employmentEndDate') {
      payload[key] = after[key] || null;
    } else {
      payload[key] = after[key];
    }
  }
  if (!sensitive) {
    for (const key of ['phone', 'email', 'alternatePhone', 'dateOfBirth', 'internalNotes']) delete payload[key];
  }
  return Object.keys(payload).length ? payload : null;
};

export const isDirty = (initialValues, currentValues, options) => toUpdatePayload(initialValues, currentValues, options) !== null;
