// client/src/components/students/StudentForm.jsx
// Admission (create) and profile (edit) form for a student record.
//
// States: idle → saving → saved, plus validation error (client or server), plan-limit / duplicate / network errors.
// Accessibility: every control is labelled; errors are tied to inputs (aria-invalid / aria-describedby via the design-system Input), announced in a
// summary that receives focus, and the first invalid field is focused. Unsaved changes are guarded (beforeunload + confirm on Cancel).
// Double submission is impossible: the submit is ignored while saving and the controls are disabled.
//
// PRIVACY: nothing typed here is kept anywhere but in this component's state — no localStorage, no sessionStorage, no draft cache — and nothing is
// logged. A caller who may not see the personal details (the server omits them) gets a form without those fields.
//
// Client validation is a convenience: the server validates everything again.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Input, Select } from '../forms';
import { Button, Card } from '../ui';
import { Alert, ConfirmationDialog } from '../feedback';
import { INDIAN_STATES } from '../../constants/geo';
import { PlanLimitNotice } from '../subscription';
import { useSubscription } from '../../context/SubscriptionContext';
import { isPlanGate } from '../../utils/subscriptionPresentation';
import { createStudent, updateStudent, describeError } from '../../services/studentService';
import {
  EMPTY_STUDENT_FORM,
  isDirty,
  mapServerErrors,
  normalizeStudentValues,
  studentToFormValues,
  toCreatePayload,
  toUpdatePayload,
  validateStudentValues,
} from '../../utils/studentValidation';

const FIELD_ORDER = [
  'branchId', 'firstName', 'middleName', 'lastName', 'dateOfBirth', 'gender', 'phone', 'email',
  'line1', 'line2', 'city', 'state', 'pincode', 'country', 'grade', 'schoolName', 'admissionDate',
];

const ERROR_TITLES = {
  network: 'Connection problem',
  validation: 'Please fix the highlighted fields',
  conflict: 'This student may already exist',
  forbidden: 'Not allowed',
  notFound: 'Not found',
  auth: 'Session expired',
  server: 'Server error',
};

const SectionHeading = ({ children, id }) => <h2 id={id} className="text-sm font-semibold uppercase tracking-wide text-slate-900">{children}</h2>;

/**
 * @param {{
 *   mode: 'create'|'edit',
 *   student?: object,                      // the API DTO (edit)
 *   branches?: Array<{ id: string, name: string, status: string }>,   // the branches the caller may admit into (create)
 *   onSaved: (student: object) => void,
 *   onCancel: () => void,
 * }} props
 */
export const StudentForm = ({ mode = 'create', student, branches = [], onSaved, onCancel }) => {
  const isEdit = mode === 'edit';
  // The server OMITS the personal details for a caller who may not see them; such a caller can neither read nor change them.
  const sensitive = !isEdit || Boolean(student && Object.hasOwn(student, 'phone'));
  const choices = useMemo(() => branches.filter((b) => b.status !== 'archived'), [branches]);

  const baseline = useMemo(() => {
    if (isEdit && student) return studentToFormValues(student);
    return { ...EMPTY_STUDENT_FORM, branchId: choices.length === 1 ? choices[0].id : '' };
  }, [isEdit, student, choices]);

  const [values, setValues] = useState(baseline);
  const [initial, setInitial] = useState(baseline);
  const [touched, setTouched] = useState({});
  const [serverFieldErrors, setServerFieldErrors] = useState({});
  const [status, setStatus] = useState('idle'); // idle | saving | saved
  const [banner, setBanner] = useState(null); // { kind, message, info? }
  const [confirmLeave, setConfirmLeave] = useState(false);
  const plan = useSubscription();
  const canManagePlan = plan.can('subscription.read'); // only institute administrators have a subscription page to link to

  const fieldRefs = useRef({});
  const bannerRef = useRef(null);

  const clientResult = useMemo(() => validateStudentValues(values, { requireBranch: !isEdit }), [values, isEdit]);
  const dirty = isEdit ? isDirty(initial, values) : FIELD_ORDER.some((k) => (values[k] || '') !== (baseline[k] || ''));

  useEffect(() => {
    if (banner && banner.kind === 'validation' && clientResult.isValid && Object.keys(serverFieldErrors).length === 0) setBanner(null);
  }, [banner, clientResult.isValid, serverFieldErrors]);

  // Warn before leaving the page with unsaved changes.
  useEffect(() => {
    if (!dirty || status === 'saving') return undefined;
    const handler = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty, status]);

  const errorFor = (field) => serverFieldErrors[field] || (touched[field] ? clientResult.errors[field] : undefined);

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

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (status === 'saving') return; // no double submission
    setBanner(null);

    const { errors, values: normalized, isValid } = clientResult;
    if (!isValid) {
      setTouched(Object.fromEntries(FIELD_ORDER.map((f) => [f, true])));
      const n = Object.keys(errors).length;
      setBanner({ kind: 'validation', message: `${n} field${n === 1 ? '' : 's'} need${n === 1 ? 's' : ''} attention.` });
      requestAnimationFrame(() => focusFirstInvalid(errors));
      return;
    }

    let payload;
    if (isEdit) {
      payload = toUpdatePayload(initial, normalized);
      if (!payload) {
        setBanner({ kind: 'info', message: 'There are no changes to save.' });
        return;
      }
    } else {
      payload = toCreatePayload(normalized);
    }

    setStatus('saving');
    try {
      const saved = isEdit ? await updateStudent(student.id, payload) : await createStudent(payload);
      const savedValues = studentToFormValues(saved);
      setValues(savedValues);
      setInitial(savedValues);
      setServerFieldErrors({});
      setStatus('saved');
      onSaved(saved);
    } catch (error) {
      const info = describeError(error);
      const mapped = mapServerErrors(info.fieldErrors);
      setServerFieldErrors(mapped);
      setTouched(Object.fromEntries(FIELD_ORDER.map((f) => [f, true])));
      setBanner({ kind: info.kind, message: info.message, info: isPlanGate(info.code) ? info : null });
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
    <form onSubmit={handleSubmit} noValidate aria-label={isEdit ? 'Edit student' : 'Admit a student'} className="space-y-6">
      {banner && banner.info && (
        <div ref={bannerRef} tabIndex={-1} className="focus:outline-none">
          <PlanLimitNotice error={banner.info} canManage={canManagePlan} />
        </div>
      )}
      {banner && !banner.info && (
        <div ref={bannerRef} tabIndex={-1} className="focus:outline-none">
          <Alert
            variant={banner.kind === 'info' ? 'info' : banner.kind === 'conflict' ? 'warning' : 'error'}
            title={banner.kind === 'info' ? undefined : ERROR_TITLES[banner.kind] || 'Could not save'}
            message={banner.message}
            onClose={() => setBanner(null)}
          />
        </div>
      )}

      <fieldset disabled={saving} className="min-w-0 space-y-6">
        <Card>
          <Card.Body className="space-y-4">
            <SectionHeading id="student-identity">Student</SectionHeading>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2" role="group" aria-labelledby="student-identity">
              {!isEdit && (
                <div className="sm:col-span-2">
                  <Select label="Branch" required placeholder="Choose a branch" helperText="The branch the student is admitted to. It cannot be changed later." {...bind('branchId')}>
                    {choices.map((b) => <option key={b.id} value={b.id}>{b.name}{b.status === 'suspended' ? ' (suspended)' : ''}</option>)}
                  </Select>
                </div>
              )}
              <Input label="First name" required autoComplete="off" maxLength={60} {...bind('firstName')} />
              <Input label="Middle name" autoComplete="off" maxLength={60} helperText="Helps tell apart students with the same name." {...bind('middleName')} />
              <Input label="Last name" autoComplete="off" maxLength={60} {...bind('lastName')} />
              {sensitive && (
                <>
                  <Input label="Date of birth" type="date" max={new Date().toISOString().slice(0, 10)} {...bind('dateOfBirth')} />
                  <Select label="Gender" placeholder="" {...bind('gender')}>
                    <option value="">Not stated</option>
                    <option value="female">Female</option>
                    <option value="male">Male</option>
                    <option value="other">Other</option>
                  </Select>
                </>
              )}
            </div>
          </Card.Body>
        </Card>

        {sensitive ? (
          <>
            <Card>
              <Card.Body className="space-y-4">
                <SectionHeading id="student-contact">Contact</SectionHeading>
                <p className="text-sm text-slate-600">Provide a phone number or an email address (or both).</p>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2" role="group" aria-labelledby="student-contact">
                  <Input label="Phone" type="tel" inputMode="numeric" autoComplete="off" placeholder="10-digit mobile" {...bind('phone')} />
                  <Input label="Email" type="email" autoComplete="off" placeholder="name@example.com" {...bind('email')} />
                </div>
              </Card.Body>
            </Card>

            <Card>
              <Card.Body className="space-y-4">
                <SectionHeading id="student-address">Address</SectionHeading>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2" role="group" aria-labelledby="student-address">
                  <div className="sm:col-span-2"><Input label="Address line 1" autoComplete="off" maxLength={200} {...bind('line1')} /></div>
                  <div className="sm:col-span-2"><Input label="Address line 2" autoComplete="off" maxLength={200} {...bind('line2')} /></div>
                  <Input label="City / district" autoComplete="off" maxLength={100} {...bind('city')} />
                  <Input label="State" autoComplete="off" maxLength={100} list="student-state-options" {...bind('state')} />
                  <Input label="PIN code" inputMode="numeric" autoComplete="off" maxLength={6} placeholder="6 digits" {...bind('pincode')} />
                  <Input label="Country" autoComplete="off" maxLength={100} {...bind('country')} />
                  <datalist id="student-state-options">{INDIAN_STATES.map((s) => <option key={s} value={s} />)}</datalist>
                </div>
              </Card.Body>
            </Card>
          </>
        ) : (
          <Alert variant="info" message="You do not have permission to view or change this student's personal details (date of birth, gender, contact and address)." />
        )}

        <Card>
          <Card.Body className="space-y-4">
            <SectionHeading id="student-academic">Academic</SectionHeading>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2" role="group" aria-labelledby="student-academic">
              <Input label="Grade / class" autoComplete="off" maxLength={50} placeholder="e.g. Class 11" {...bind('grade')} />
              <Input label="School or college" autoComplete="off" maxLength={150} {...bind('schoolName')} />
              {!isEdit && (
                <Input label="Admission date" type="date" helperText="Leave empty for today." {...bind('admissionDate')} />
              )}
            </div>
          </Card.Body>
        </Card>
      </fieldset>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-600" role="status" aria-live="polite">
          {saving ? 'Saving…' : status === 'saved' ? 'Saved.' : dirty ? 'You have unsaved changes.' : ''}
        </p>
        <div className="flex flex-col-reverse gap-2.5 sm:flex-row">
          <Button variant="secondary" onClick={handleCancel} disabled={saving} className="min-h-[44px] w-full sm:w-auto">Cancel</Button>
          <Button type="submit" isLoading={saving} className="min-h-[44px] w-full sm:w-auto">
            {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Admit student'}
          </Button>
        </div>
      </div>

      <ConfirmationDialog
        isOpen={confirmLeave}
        onClose={() => setConfirmLeave(false)}
        onConfirm={() => {
          setConfirmLeave(false);
          onCancel();
        }}
        title="Discard changes?"
        message="You have unsaved changes. If you leave now they will be lost."
        confirmText="Discard changes"
        cancelText="Keep editing"
        isDangerous
      />
    </form>
  );
};

export default StudentForm;
