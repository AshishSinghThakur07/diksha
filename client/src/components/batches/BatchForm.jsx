// client/src/components/batches/BatchForm.jsx
// Create / edit form for a batch. The branch is choosable only on create (it is immutable afterwards);
// the batch code is choosable only on create (it never changes once staff start referring to the batch by it).
//
// Client validation is a convenience: the server validates everything again and is the only authority.

import React, { useMemo, useState } from 'react';
import { Input, Textarea, Select } from '../forms';
import { Button, Card } from '../ui';
import { Alert } from '../feedback';
import { useBranches } from '../../context/BranchContext';
import { createBatch, updateBatch, describeError } from '../../services/batchService';

const ERROR_TITLES = {
  network: 'Connection problem',
  validation: 'Please fix the highlighted fields',
  conflict: 'That conflicts with an existing batch',
  forbidden: 'Not allowed',
  notFound: 'Batch not found',
  auth: 'Session expired',
  server: 'Server error',
};

const emptyValues = (batch) => ({
  branchId: batch ? batch.branch.id : '',
  name: batch ? batch.name : '',
  batchCode: batch ? batch.batchCode : '',
  description: batch ? batch.description : '',
  capacity: batch && batch.capacity !== null ? String(batch.capacity) : '',
  startDate: batch && batch.startDate ? batch.startDate.slice(0, 10) : '',
  endDate: batch && batch.endDate ? batch.endDate.slice(0, 10) : '',
});

/**
 * @param {{ mode: 'create'|'edit', batch?: object, onSaved: (batch: object) => void, onCancel: () => void }} props
 */
export const BatchForm = ({ mode = 'create', batch, onSaved, onCancel }) => {
  const isEdit = mode === 'edit';
  const { branches } = useBranches();
  const [values, setValues] = useState(() => emptyValues(batch));
  const [fieldErrors, setFieldErrors] = useState({});
  const [status, setStatus] = useState('idle'); // idle | saving
  const [banner, setBanner] = useState(null);

  const errors = useMemo(() => {
    const e = {};
    if (!isEdit && !values.branchId) e.branchId = 'Choose a branch.';
    if (!values.name.trim() || values.name.trim().length < 2) e.name = 'Batch name must be at least 2 characters.';
    if (!isEdit && !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,18}[A-Za-z0-9])?$/.test(values.batchCode.trim())) {
      e.batchCode = 'Batch code must be 1–20 characters: letters or digits, with hyphens allowed inside.';
    }
    if (values.capacity && (!/^\d+$/.test(values.capacity) || Number(values.capacity) < 1 || Number(values.capacity) > 500)) {
      e.capacity = 'Capacity must be a whole number between 1 and 500.';
    }
    if (values.startDate && values.endDate && values.endDate < values.startDate) e.endDate = 'End date cannot be before the start date.';
    return e;
  }, [values, isEdit]);

  const errorFor = (field) => fieldErrors[field] || errors[field];

  const setField = (field) => (event) => {
    const { value } = event.target;
    setValues((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (status === 'saving') return;
    setBanner(null);
    if (Object.keys(errors).length > 0) {
      setBanner({ kind: 'validation', message: 'Please fix the highlighted fields.' });
      return;
    }

    const body = isEdit
      ? {
          name: values.name.trim(),
          description: values.description.trim(),
          capacity: values.capacity ? Number(values.capacity) : null,
          startDate: values.startDate || null,
          endDate: values.endDate || null,
        }
      : {
          branchId: values.branchId,
          name: values.name.trim(),
          batchCode: values.batchCode.trim().toUpperCase(),
          description: values.description.trim(),
          ...(values.capacity ? { capacity: Number(values.capacity) } : {}),
          ...(values.startDate ? { startDate: values.startDate } : {}),
          ...(values.endDate ? { endDate: values.endDate } : {}),
        };

    setStatus('saving');
    try {
      const saved = isEdit ? await updateBatch(batch.id, body) : await createBatch(body);
      setStatus('idle');
      onSaved(saved);
    } catch (error) {
      const info = describeError(error);
      setFieldErrors(info.fieldErrors || {});
      setBanner({ kind: info.kind, message: info.message });
      setStatus('idle');
    }
  };

  const saving = status === 'saving';

  return (
    <form onSubmit={handleSubmit} noValidate aria-label={isEdit ? 'Edit batch' : 'Create batch'} className="space-y-6">
      {banner && (
        <Alert variant={banner.kind === 'conflict' ? 'warning' : 'error'} title={ERROR_TITLES[banner.kind] || 'Could not save'} message={banner.message} onClose={() => setBanner(null)} />
      )}

      <fieldset disabled={saving} className="space-y-6 min-w-0">
        <Card>
          <Card.Body className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {!isEdit && (
                <div className="sm:col-span-2">
                  <Select label="Branch" required error={errorFor('branchId')} value={values.branchId} onChange={setField('branchId')}>
                    {branches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.code})</option>)}
                  </Select>
                </div>
              )}
              <div className="sm:col-span-2">
                <Input label="Batch name" required maxLength={150} placeholder="e.g. Morning Batch — Class 10" error={errorFor('name')} value={values.name} onChange={setField('name')} />
              </div>
              <Input
                label="Batch code"
                required={!isEdit}
                disabled={isEdit}
                maxLength={20}
                placeholder="MB-01"
                className="uppercase"
                helperText={isEdit ? 'Cannot be changed once created.' : 'Short code staff will use to refer to this batch.'}
                error={errorFor('batchCode')}
                value={values.batchCode}
                onChange={setField('batchCode')}
              />
              <Input label="Capacity" type="number" min={1} max={500} placeholder="Optional" helperText="Leave blank for no limit." error={errorFor('capacity')} value={values.capacity} onChange={setField('capacity')} />
              <Input label="Start date" type="date" value={values.startDate} onChange={setField('startDate')} />
              <Input label="End date" type="date" error={errorFor('endDate')} value={values.endDate} onChange={setField('endDate')} />
              <div className="sm:col-span-2">
                <Textarea label="Description" rows={3} maxLength={1000} placeholder="Optional" value={values.description} onChange={setField('description')} />
              </div>
            </div>
          </Card.Body>
        </Card>
      </fieldset>

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
        <Button variant="secondary" onClick={onCancel} disabled={saving} className="w-full sm:w-auto">Cancel</Button>
        <Button type="submit" isLoading={saving} className="w-full sm:w-auto">{saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create batch'}</Button>
      </div>
    </form>
  );
};

export default BatchForm;
