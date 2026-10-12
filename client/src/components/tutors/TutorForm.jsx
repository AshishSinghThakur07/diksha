// client/src/components/tutors/TutorForm.jsx
// Create / edit form for a tutor profile (identity, contact, professional, employment). On create, a branch-scoped caller must choose at
// least one of their own branches (the server requires it — tutor.service.js createTutor); an institute-wide caller may leave it unassigned.
//
// States: idle → saving → saved, plus validation error (client or server), server error, network error.
// Accessibility: every control is labelled; errors are tied to inputs, announced in a role="alert" summary that receives focus, and the
// first invalid field is focused. Client validation is a convenience: the server validates everything again.

import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Input, Textarea, Select, DateInput, NumberInput, Checkbox } from '../forms';
import { Button, Card } from '../ui';
import { Alert, ConfirmationDialog } from '../feedback';
import { useBranches } from '../../context/BranchContext';
import { createTutor, updateTutor, describeError } from '../../services/tutorService';
import {
  EMPTY_TUTOR_FORM, EMPLOYMENT_TYPES, tutorToFormValues, isDirty, toCreatePayload, toUpdatePayload, validateTutorValues,
} from '../../utils/tutorValidation';

const FIELD_ORDER = [
  'firstName', 'middleName', 'lastName', 'phone', 'email', 'alternatePhone', 'dateOfBirth',
  'qualificationSummary', 'experienceYears', 'specialization', 'bio', 'employmentType', 'joiningDate', 'employmentEndDate', 'internalNotes',
];

const EMPLOYMENT_LABELS = { full_time: 'Full-time', part_time: 'Part-time', contract: 'Contract', visiting: 'Visiting' };

const ERROR_TITLES = {
  network: 'Connection problem',
  validation: 'Please fix the highlighted fields',
  conflict: 'That conflicts with an existing tutor',
  forbidden: 'Not allowed',
  notFound: 'Tutor not found',
  auth: 'Session expired',
  server: 'Server error',
};

const SectionHeading = ({ children, id }) => (
  <h2 id={id} className="text-sm font-semibold text-slate-900 uppercase tracking-wide">{children}</h2>
);

const mapServerErrors = (errors = {}) => errors; // field names already match 1:1 with this form

/**
 * @param {{ mode:'create'|'edit', tutor?: object, onSaved: (tutor:object)=>void, onCancel: ()=>void }} props
 */
export const TutorForm = ({ mode = 'create', tutor, onSaved, onCancel }) => {
  const isEdit = mode === 'edit';
  const { isInstituteWide, branches: myBranches, can } = useBranches();
  const sensitive = can('tutor.view_sensitive_fields');
  const baseline = useMemo(() => (isEdit && tutor ? tutorToFormValues(tutor) : { ...EMPTY_TUTOR_FORM }), [isEdit, tutor]);

  const [values, setValues] = useState(baseline);
  const [initial, setInitial] = useState(baseline);
  const [touched, setTouched] = useState({});
  const [serverFieldErrors, setServerFieldErrors] = useState({});
  const [status, setStatus] = useState('idle');
  const [banner, setBanner] = useState(null);
  const [branchIds, setBranchIds] = useState([]);
  const [confirmLeave, setConfirmLeave] = useState(false);

  const fieldRefs = useRef({});
  const bannerRef = useRef(null);
  const liveRef = useRef(null);

  const clientResult = useMemo(() => validateTutorValues(values), [values]);
  const dirty = isEdit ? isDirty(initial, values, { sensitive }) : FIELD_ORDER.some((k) => (values[k] || '') !== (EMPTY_TUTOR_FORM[k] || ''));
  const branchRequired = !isEdit && !isInstituteWide;

  const errorFor = (field) => (serverFieldErrors[field] ? serverFieldErrors[field] : touched[field] ? clientResult.errors[field] : undefined);

  const setField = (field) => (event) => {
    const { value } = event.target;
    setStatus((s) => (s === 'saved' ? 'idle' : s));
    setServerFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
    setValues((prev) => ({ ...prev, [field]: value }));
  };

  const markTouched = (field) => () => setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));

  const focusFirstInvalid = useCallback((errors) => {
    const first = FIELD_ORDER.find((f) => errors[f]);
    const el = first && fieldRefs.current[first];
    if (el) el.focus();
    else bannerRef.current?.focus();
  }, []);

  const bind = (field) => ({
    ref: (el) => { fieldRefs.current[field] = el; },
    value: values[field],
    onChange: setField(field),
    onBlur: markTouched(field),
    error: errorFor(field),
  });

  const toggleBranch = (id) => setBranchIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (status === 'saving') return;
    setBanner(null);

    const { errors, values: normalized, isValid } = clientResult;
    const branchMissing = branchRequired && branchIds.length === 0;
    if (!isValid || branchMissing) {
      setTouched(Object.fromEntries(FIELD_ORDER.map((f) => [f, true])));
      const count = Object.keys(errors).length + (branchMissing ? 1 : 0);
      setBanner({ kind: 'validation', message: `${count} field${count === 1 ? '' : 's'} need attention.` });
      if (branchMissing) requestAnimationFrame(() => bannerRef.current?.focus());
      else requestAnimationFrame(() => focusFirstInvalid(errors));
      return;
    }

    let payload;
    if (isEdit) {
      payload = toUpdatePayload(initial, normalized, { sensitive });
      if (!payload) {
        setBanner({ kind: 'info', message: 'There are no changes to save.' });
        return;
      }
    } else {
      payload = toCreatePayload(normalized, branchIds);
    }

    setStatus('saving');
    try {
      const saved = isEdit ? await updateTutor(tutor.id, payload) : await createTutor(payload);
      const savedValues = tutorToFormValues(saved);
      setValues(savedValues);
      setInitial(savedValues);
      setServerFieldErrors({});
      setStatus('saved');
      if (liveRef.current) liveRef.current.textContent = 'Tutor saved.';
      onSaved(saved);
    } catch (error) {
      const info = describeError(error);
      const mapped = mapServerErrors(info.fieldErrors);
      setServerFieldErrors(mapped);
      setTouched(Object.fromEntries(FIELD_ORDER.map((f) => [f, true])));
      setBanner({ kind: info.kind, message: info.message });
      setStatus('idle');
      requestAnimationFrame(() => (Object.keys(mapped).length ? focusFirstInvalid(mapped) : bannerRef.current?.focus()));
    }
  };

  const handleCancel = () => {
    if (dirty) setConfirmLeave(true);
    else onCancel();
  };

  const saving = status === 'saving';

  return (
    <form onSubmit={handleSubmit} noValidate aria-label={isEdit ? 'Edit tutor' : 'Create tutor'} className="space-y-6">
      {banner && (
        <div ref={bannerRef} tabIndex={-1} className="focus:outline-none">
          <Alert
            variant={banner.kind === 'info' ? 'info' : banner.kind === 'conflict' ? 'warning' : 'error'}
            title={banner.kind === 'info' ? undefined : ERROR_TITLES[banner.kind] || 'Could not save'}
            message={banner.message}
            onClose={() => setBanner(null)}
          />
        </div>
      )}

      <fieldset disabled={saving} className="space-y-6 min-w-0">
        <Card>
          <Card.Body className="space-y-4">
            <SectionHeading id="tutor-identity">Identity</SectionHeading>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4" role="group" aria-labelledby="tutor-identity">
              <Input label="First name" required autoComplete="off" maxLength={60} {...bind('firstName')} />
              <Input label="Middle name" autoComplete="off" maxLength={60} {...bind('middleName')} />
              <Input label="Last name" autoComplete="off" maxLength={60} {...bind('lastName')} />
            </div>
          </Card.Body>
        </Card>

        <Card>
          <Card.Body className="space-y-4">
            <SectionHeading id="tutor-contact">Contact</SectionHeading>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4" role="group" aria-labelledby="tutor-contact">
              <Input label="Phone" type="tel" inputMode="numeric" autoComplete="off" placeholder="10-digit mobile" {...bind('phone')} />
              <Input label="Email" type="email" autoComplete="off" {...bind('email')} />
              {sensitive && <Input label="Alternate phone" type="tel" inputMode="numeric" autoComplete="off" {...bind('alternatePhone')} />}
              {sensitive && <DateInput label="Date of birth" {...bind('dateOfBirth')} />}
            </div>
          </Card.Body>
        </Card>

        <Card>
          <Card.Body className="space-y-4">
            <SectionHeading id="tutor-professional">Professional information</SectionHeading>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4" role="group" aria-labelledby="tutor-professional">
              <div className="sm:col-span-2">
                <Input label="Qualification summary" autoComplete="off" maxLength={300} placeholder="e.g. M.Sc. Physics, B.Ed." {...bind('qualificationSummary')} />
              </div>
              <NumberInput label="Years of experience" min={0} max={60} {...bind('experienceYears')} />
              <Input label="Specialization" autoComplete="off" maxLength={150} {...bind('specialization')} />
              <div className="sm:col-span-2">
                <Textarea label="Bio" rows={3} maxLength={1000} placeholder="Optional" {...bind('bio')} />
              </div>
            </div>
          </Card.Body>
        </Card>

        <Card>
          <Card.Body className="space-y-4">
            <SectionHeading id="tutor-employment">Employment</SectionHeading>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4" role="group" aria-labelledby="tutor-employment">
              <Select label="Employment type" placeholder="Not specified" {...bind('employmentType')}>
                <option value="">Not specified</option>
                {EMPLOYMENT_TYPES.map((t) => <option key={t} value={t}>{EMPLOYMENT_LABELS[t]}</option>)}
              </Select>
              <DateInput label="Joining date" {...bind('joiningDate')} />
              <DateInput label="Employment end date" helperText="Optional — leave blank for an ongoing engagement." {...bind('employmentEndDate')} />
            </div>
          </Card.Body>
        </Card>

        {sensitive && (
          <Card>
            <Card.Body className="space-y-4">
              <SectionHeading id="tutor-notes">Internal notes</SectionHeading>
              <Textarea aria-labelledby="tutor-notes" rows={3} maxLength={2000} helperText="Visible only to staff who can see sensitive fields." {...bind('internalNotes')} />
            </Card.Body>
          </Card>
        )}

        {!isEdit && myBranches.length > 0 && (
          <Card>
            <Card.Body className="space-y-3">
              <SectionHeading id="tutor-branches">
                Branches{branchRequired && <span className="ml-1 text-red-600" aria-hidden="true">*</span>}
              </SectionHeading>
              <p className="text-sm text-slate-500" id="tutor-branches-help">
                {branchRequired
                  ? 'Choose at least one of your branches so you can find this tutor again.'
                  : 'Optional — you can assign branches later from the tutor\'s profile.'}
              </p>
              <div className="space-y-2" role="group" aria-labelledby="tutor-branches" aria-describedby="tutor-branches-help">
                {myBranches.map((b) => (
                  <Checkbox key={b.id} label={b.name} checked={branchIds.includes(b.id)} onChange={() => toggleBranch(b.id)} />
                ))}
              </div>
            </Card.Body>
          </Card>
        )}
      </fieldset>

      <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
        <p ref={liveRef} className="text-sm text-slate-500" role="status" aria-live="polite">
          {saving ? 'Saving…' : status === 'saved' ? 'Tutor saved.' : dirty ? 'You have unsaved changes.' : ''}
        </p>
        <div className="flex flex-col-reverse sm:flex-row gap-2.5">
          <Button variant="secondary" onClick={handleCancel} disabled={saving} className="w-full sm:w-auto">Cancel</Button>
          <Button type="submit" isLoading={saving} className="w-full sm:w-auto">{saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create tutor'}</Button>
        </div>
      </div>

      <ConfirmationDialog
        isOpen={confirmLeave}
        onClose={() => setConfirmLeave(false)}
        onConfirm={() => { setConfirmLeave(false); onCancel(); }}
        title="Discard changes?"
        message="You have unsaved changes. If you leave now they will be lost."
        confirmText="Discard changes"
        cancelText="Keep editing"
        isDangerous
      />
    </form>
  );
};

export default TutorForm;
