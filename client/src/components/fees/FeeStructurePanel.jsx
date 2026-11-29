// client/src/components/fees/FeeStructurePanel.jsx
// Fee Structure Catalog, RHF+Zod Component Editor & Lifecycle Actions (Module 36 Sprint 7).

import { useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, Trash2 } from 'lucide-react';
import { Button, Card } from '../ui';
import {
  Badge,
  EmptyState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../data-display';
import { Input, Select } from '../forms';
import { Alert } from '../feedback';
import {
  activateFeeStructure,
  archiveFeeStructure,
  createFeeStructure,
  deactivateFeeStructure,
  describeError,
} from '../../services/feeService';
import {
  FEE_COMPONENT_TYPE_OPTIONS,
  FEE_STRUCTURE_STATUS_META,
  formatCurrencyMinor,
  toMinorUnits,
} from '../../utils/feePresentation';

const structureFormSchema = z.object({
  academicSessionId: z.string().min(1, 'Select an academic session.'),
  branchId: z.string().optional(),
  name: z.string().trim().min(2, 'Structure name is required (min 2 chars).').max(160),
  structureCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9](?:[A-Z0-9_-]{0,30}[A-Z0-9])?$/, 'Use 2-32 uppercase alphanumeric characters or hyphens.'),
  description: z.string().max(1000).optional(),
  frequency: z.enum(['one_time', 'recurring']),
  recurrenceInterval: z.string().optional(),
  installmentsEnabled: z.boolean().optional(),
  installmentsCount: z.coerce.number().int().min(1).max(60).optional(),
  intervalDays: z.coerce.number().int().min(1).max(365).optional(),
  lateFeeEnabled: z.boolean().optional(),
  lateFeeType: z.enum(['fixed', 'percentage']).optional(),
  lateFeeValue: z.coerce.number().min(0).optional(),
  graceDays: z.coerce.number().int().min(0).max(90).optional(),
  activateImmediately: z.boolean().optional(),
  components: z
    .array(
      z.object({
        componentType: z.string().min(1),
        label: z.string().trim().min(2, 'Component label required'),
        amountMajor: z.coerce.number().min(0, 'Amount must be >= 0'),
        isOptional: z.boolean().optional(),
      })
    )
    .min(1, 'Add at least one fee component'),
});

export const FeeStructurePanel = ({
  structures = [],
  sessions = [],
  branches = [],
  isOwner = false,
  onChanged,
}) => {
  const [showCreator, setShowCreator] = useState(false);
  const [actionError, setActionError] = useState('');
  const [busyId, setBusyId] = useState('');

  const {
    register,
    control,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(structureFormSchema),
    defaultValues: {
      academicSessionId: sessions[0]?._id || '',
      branchId: !isOwner && branches[0]?._id ? branches[0]._id : '',
      name: '',
      structureCode: '',
      description: '',
      frequency: 'one_time',
      recurrenceInterval: 'monthly',
      installmentsEnabled: false,
      installmentsCount: 3,
      intervalDays: 30,
      lateFeeEnabled: false,
      lateFeeType: 'fixed',
      lateFeeValue: 0,
      graceDays: 5,
      activateImmediately: true,
      components: [{ componentType: 'tuition', label: 'Tuition Fee', amountMajor: 5000, isOptional: false }],
    },
  });

  const { fields, append, remove } = useFieldArray({ control, name: 'components' });
  const frequency = watch('frequency');
  const installmentsEnabled = watch('installmentsEnabled');
  const lateFeeEnabled = watch('lateFeeEnabled');
  const lateFeeType = watch('lateFeeType');

  const onSubmit = async (values) => {
    setActionError('');
    try {
      const payload = {
        academicSessionId: values.academicSessionId,
        branchId: values.branchId || null,
        name: values.name,
        structureCode: values.structureCode.toUpperCase(),
        description: values.description || '',
        frequency: values.frequency,
        recurrenceInterval: values.frequency === 'recurring' ? values.recurrenceInterval || 'monthly' : null,
        components: values.components.map((c) => ({
          componentType: c.componentType,
          label: c.label,
          amountMinor: toMinorUnits(c.amountMajor),
          isOptional: Boolean(c.isOptional),
        })),
        installmentConfig: {
          enabled: Boolean(values.installmentsEnabled),
          installmentsCount: values.installmentsEnabled ? Number(values.installmentsCount || 1) : 1,
          intervalDays: Number(values.intervalDays || 30),
          lateFeePolicy: {
            enabled: Boolean(values.lateFeeEnabled),
            feeType: values.lateFeeType || 'fixed',
            amountMinor: values.lateFeeType === 'fixed' ? toMinorUnits(values.lateFeeValue || 0) : 0,
            percentage: values.lateFeeType === 'percentage' ? Number(values.lateFeeValue || 0) : 0,
            graceDays: Number(values.graceDays || 0),
          },
        },
        status: values.activateImmediately ? 'active' : 'draft',
      };
      await createFeeStructure(payload);
      reset();
      setShowCreator(false);
      onChanged?.();
    } catch (err) {
      setActionError(describeError(err).message);
    }
  };

  const runTransition = async (fn, id) => {
    setActionError('');
    setBusyId(id);
    try {
      await fn(id);
      onChanged?.();
    } catch (err) {
      setActionError(describeError(err).message);
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Fee Structures Catalog</h2>
          <p className="text-xs text-slate-500">Define componentized fees, installments, and late-fee policies per academic session.</p>
        </div>
        <Button size="sm" onClick={() => setShowCreator((s) => !s)}>
          <Plus className="mr-1.5 h-4 w-4" />
          {showCreator ? 'Close Editor' : 'New Fee Structure'}
        </Button>
      </div>

      {actionError && (
        <Alert variant="error" title="Fee Structure Error">
          <p>{actionError}</p>
        </Alert>
      )}

      {showCreator && (
        <Card>
          <Card.Header>
            <h3 className="text-sm font-semibold text-slate-900">Create Fee Structure</h3>
          </Card.Header>
          <Card.Body>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                <Select
                  label="Academic Session"
                  error={errors.academicSessionId?.message}
                  {...register('academicSessionId')}
                  options={[
                    { value: '', label: 'Select Session' },
                    ...sessions.map((s) => ({ value: s._id, label: s.name })),
                  ]}
                />
                <Select
                  label="Branch Scope"
                  {...register('branchId')}
                  options={[
                    ...(isOwner ? [{ value: '', label: 'Institute-Wide' }] : []),
                    ...branches.map((b) => ({ value: b._id, label: b.name })),
                  ]}
                />
                <Input label="Structure Name" error={errors.name?.message} {...register('name')} placeholder="JEE 2026 Annual" />
                <Input label="Structure Code" error={errors.structureCode?.message} {...register('structureCode')} placeholder="JEE-2026" />
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <Select
                  label="Billing Frequency"
                  {...register('frequency')}
                  options={[
                    { value: 'one_time', label: 'One-Time Fee' },
                    { value: 'recurring', label: 'Recurring Fee' },
                  ]}
                />
                {frequency === 'recurring' && (
                  <Select
                    label="Recurrence Interval"
                    {...register('recurrenceInterval')}
                    options={[
                      { value: 'monthly', label: 'Monthly' },
                      { value: 'quarterly', label: 'Quarterly' },
                      { value: 'half_yearly', label: 'Half-Yearly' },
                      { value: 'annual', label: 'Annual' },
                    ]}
                  />
                )}
                <Input label="Description (Optional)" {...register('description')} placeholder="Batch fee terms" />
              </div>

              <div className="space-y-2 rounded-lg border border-slate-200 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">Fee Components (INR)</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => append({ componentType: 'miscellaneous', label: 'Lab / Exam Fee', amountMajor: 500, isOptional: false })}
                  >
                    <Plus className="mr-1 h-3.5 w-3.5" /> Add Component
                  </Button>
                </div>
                {fields.map((field, index) => (
                  <div key={field.id} className="grid grid-cols-1 items-end gap-2 md:grid-cols-12">
                    <div className="md:col-span-3">
                      <Select
                        label="Type"
                        {...register(`components.${index}.componentType`)}
                        options={[...FEE_COMPONENT_TYPE_OPTIONS]}
                      />
                    </div>
                    <div className="md:col-span-4">
                      <Input label="Label" {...register(`components.${index}.label`)} />
                    </div>
                    <div className="md:col-span-3">
                      <Input label="Amount (₹)" type="number" step="0.01" min="0" {...register(`components.${index}.amountMajor`)} />
                    </div>
                    <div className="flex items-center gap-2 pb-2 md:col-span-2">
                      <label className="flex items-center gap-1.5 text-xs text-slate-700">
                        <input type="checkbox" {...register(`components.${index}.isOptional`)} />
                        Optional
                      </label>
                      {fields.length > 1 && (
                        <Button type="button" size="sm" variant="ghost" onClick={() => remove(index)} aria-label="Remove component">
                          <Trash2 className="h-4 w-4 text-rose-600" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 p-3 md:grid-cols-4">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input type="checkbox" {...register('installmentsEnabled')} />
                  Enable Multi-Installment Split
                </label>
                {installmentsEnabled && (
                  <>
                    <Input label="Installments" type="number" min="1" max="60" {...register('installmentsCount')} />
                    <Input label="Interval (Days)" type="number" min="1" max="365" {...register('intervalDays')} />
                  </>
                )}
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input type="checkbox" {...register('lateFeeEnabled')} />
                  Enable Late Fee Penalty
                </label>
                {lateFeeEnabled && (
                  <>
                    <Select
                      label="Penalty Type"
                      {...register('lateFeeType')}
                      options={[
                        { value: 'fixed', label: 'Fixed Amount (₹)' },
                        { value: 'percentage', label: 'Percentage (%)' },
                      ]}
                    />
                    <Input
                      label={lateFeeType === 'percentage' ? 'Penalty (%)' : 'Penalty (₹)'}
                      type="number"
                      step="0.01"
                      min="0"
                      {...register('lateFeeValue')}
                    />
                    <Input label="Grace Period (Days)" type="number" min="0" max="90" {...register('graceDays')} />
                  </>
                )}
              </div>

              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input type="checkbox" {...register('activateImmediately')} />
                  Activate immediately for student fee assignments
                </label>
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting ? 'Saving...' : 'Save Fee Structure'}
                </Button>
              </div>
            </form>
          </Card.Body>
        </Card>
      )}

      <Card>
        <Card.Body>
          {structures.length === 0 ? (
            <EmptyState
              headingLevel={3}
              title="No fee structures configured"
              description="Create an academic fee structure above before assigning fees to students."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Structure</TableHead>
                  <TableHead>Code / Ver</TableHead>
                  <TableHead>Session</TableHead>
                  <TableHead>Total (Mandatory)</TableHead>
                  <TableHead>Installments</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {structures.map((st) => {
                  const meta = FEE_STRUCTURE_STATUS_META[st.status] || FEE_STRUCTURE_STATUS_META.draft;
                  return (
                    <TableRow key={st._id}>
                      <TableCell className="font-medium text-slate-900">{st.name}</TableCell>
                      <TableCell>
                        {st.structureCode} · v{st.version}
                      </TableCell>
                      <TableCell>{st.academicSessionId?.name || '—'}</TableCell>
                      <TableCell>
                        {formatCurrencyMinor(st.totalAmountMinor, st.currency)}{' '}
                        <span className="text-xs text-slate-500">({formatCurrencyMinor(st.mandatoryAmountMinor, st.currency)})</span>
                      </TableCell>
                      <TableCell>
                        {st.installmentConfig?.enabled
                          ? `${st.installmentConfig.installmentsCount} × ${st.installmentConfig.intervalDays}d`
                          : 'Single Payment'}
                      </TableCell>
                      <TableCell>
                        <Badge variant={meta.variant}>{meta.label}</Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1.5">
                          {(st.status === 'draft' || st.status === 'inactive') && (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busyId === st._id}
                              onClick={() => runTransition(activateFeeStructure, st._id)}
                            >
                              Activate
                            </Button>
                          )}
                          {st.status === 'active' && (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busyId === st._id}
                              onClick={() => runTransition(deactivateFeeStructure, st._id)}
                            >
                              Deactivate
                            </Button>
                          )}
                          {st.status !== 'archived' && (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={busyId === st._id}
                              onClick={() => runTransition(archiveFeeStructure, st._id)}
                            >
                              Archive
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </Card.Body>
      </Card>
    </div>
  );
};
