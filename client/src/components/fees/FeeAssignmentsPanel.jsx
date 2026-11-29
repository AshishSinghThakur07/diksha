// client/src/components/fees/FeeAssignmentsPanel.jsx
// Student/Batch Bulk Fee Assignment Preview, Outstanding Dues Table, Snapshot Inspector & Concession Request Form (Module 36 Sprint 7).

import { useState } from 'react';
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
import { Input, SearchInput, Select } from '../forms';
import { Alert } from '../feedback';
import {
  assignStudentFee,
  bulkAssignFees,
  cancelStudentFee,
  describeError,
  getStudentFeeById,
  previewBulkAssignment,
  requestConcession,
} from '../../services/feeService';
import {
  CONCESSION_TYPE_OPTIONS,
  INSTALLMENT_STATUS_META,
  STUDENT_FEE_STATUS_META,
  formatCurrencyMinor,
  formatDateShort,
  toMinorUnits,
} from '../../utils/feePresentation';

export const FeeAssignmentsPanel = ({
  structures = [],
  batches = [],
  students = [],
  studentFees = [],
  search = '',
  onSearchChange,
  statusFilter = '',
  onStatusFilterChange,
  onChanged,
}) => {
  const activeStructures = structures.filter((s) => s.status === 'active');

  const [structureId, setStructureId] = useState(activeStructures[0]?._id || '');
  const [assignMode, setAssignMode] = useState('batch');
  const [batchId, setBatchId] = useState(batches[0]?._id || '');
  const [studentId, setStudentId] = useState(students[0]?._id || '');
  const [includeOptional, setIncludeOptional] = useState(false);
  const [previewData, setPreviewData] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const [selectedFeeDetail, setSelectedFeeDetail] = useState(null);
  const [concessionType, setConcessionType] = useState('concession_fixed');
  const [concessionAmountMajor, setConcessionAmountMajor] = useState('');
  const [concessionPct, setConcessionPct] = useState('');
  const [concessionReason, setConcessionReason] = useState('');

  const handlePreview = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    setBusy(true);
    try {
      const res = await previewBulkAssignment({
        feeStructureId: structureId,
        batchId,
        includeOptionalComponents: includeOptional,
      });
      setPreviewData(res);
    } catch (err) {
      setErrorMsg(describeError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const handleAssign = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    setBusy(true);
    try {
      if (assignMode === 'batch') {
        const res = await bulkAssignFees({
          feeStructureId: structureId,
          batchId,
          includeOptionalComponents: includeOptional,
        });
        setSuccessMsg(`Assigned fees to ${res.assignedCount} student(s) (${res.skippedCount} skipped as already assigned or ineligible).`);
        setPreviewData(null);
      } else {
        await assignStudentFee({
          feeStructureId: structureId,
          studentId,
          batchId: batchId || null,
          includeOptionalComponents: includeOptional,
        });
        setSuccessMsg('Student fee assigned successfully.');
      }
      onChanged?.();
    } catch (err) {
      setErrorMsg(describeError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const openFeeDetail = async (id) => {
    setErrorMsg('');
    try {
      const detail = await getStudentFeeById(id);
      setSelectedFeeDetail(detail);
    } catch (err) {
      setErrorMsg(describeError(err).message);
    }
  };

  const handleRequestConcession = async (e) => {
    e.preventDefault();
    if (!selectedFeeDetail) return;
    setErrorMsg('');
    setSuccessMsg('');
    setBusy(true);
    try {
      await requestConcession(selectedFeeDetail._id, {
        adjustmentType: concessionType,
        ...(concessionType === 'concession_percentage'
          ? { percentage: Number(concessionPct) }
          : { amountMinor: toMinorUnits(concessionAmountMajor) }),
        reason: concessionReason,
      });
      setSuccessMsg('Concession request submitted for approval.');
      setConcessionAmountMajor('');
      setConcessionPct('');
      setConcessionReason('');
      await openFeeDetail(selectedFeeDetail._id);
      onChanged?.();
    } catch (err) {
      setErrorMsg(describeError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const handleCancelFee = async (feeId) => {
    setErrorMsg('');
    setBusy(true);
    try {
      await cancelStudentFee(feeId, 'Cancelled by fee administrator');
      setSelectedFeeDetail(null);
      onChanged?.();
    } catch (err) {
      setErrorMsg(describeError(err).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <Card.Header>
          <h2 className="text-base font-semibold text-slate-900">Assign Fees (Individual &amp; Batch Bulk Preview)</h2>
          <p className="text-xs text-slate-500">Preview eligible students, prevent duplicates, and freeze fee term snapshots.</p>
        </Card.Header>
        <Card.Body className="space-y-3">
          {errorMsg && (
            <Alert variant="error" title="Operation Failed">
              <p>{errorMsg}</p>
            </Alert>
          )}
          {successMsg && (
            <Alert variant="success" title="Success">
              <p>{successMsg}</p>
            </Alert>
          )}

          <div className="flex flex-wrap items-end gap-3">
            <Select
              label="Active Fee Structure"
              value={structureId}
              onChange={(e) => {
                setStructureId(e.target.value);
                setPreviewData(null);
              }}
              options={
                activeStructures.length > 0
                  ? activeStructures.map((s) => ({
                    value: s._id,
                    label: `${s.name} (${formatCurrencyMinor(s.mandatoryAmountMinor, s.currency)})`,
                  }))
                  : [{ value: '', label: 'Activate a fee structure first' }]
              }
            />
            <Select
              label="Mode"
              value={assignMode}
              onChange={(e) => {
                setAssignMode(e.target.value);
                setPreviewData(null);
              }}
              options={[
                { value: 'batch', label: 'Batch Bulk Assignment' },
                { value: 'single', label: 'Single Student' },
              ]}
            />
            {assignMode === 'batch' ? (
              <Select
                label="Target Batch"
                value={batchId}
                onChange={(e) => {
                  setBatchId(e.target.value);
                  setPreviewData(null);
                }}
                options={[
                  { value: '', label: 'Select Batch' },
                  ...batches.map((b) => ({ value: b._id, label: `${b.name} (${b.batchCode})` })),
                ]}
              />
            ) : (
              <Select
                label="Student"
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                options={[
                  { value: '', label: 'Select Student' },
                  ...students.map((s) => ({
                    value: s._id,
                    label: `${s.firstName} ${s.lastName} (${s.admissionNumber})`,
                  })),
                ]}
              />
            )}
            <label className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-700">
              <input type="checkbox" checked={includeOptional} onChange={(e) => setIncludeOptional(e.target.checked)} />
              Include optional components
            </label>
            <div className="ml-auto flex gap-2">
              {assignMode === 'batch' && (
                <Button variant="secondary" size="sm" disabled={busy || !structureId || !batchId} onClick={handlePreview}>
                  Preview Bulk Assign
                </Button>
              )}
              <Button
                size="sm"
                disabled={busy || !structureId || (assignMode === 'batch' ? !batchId : !studentId)}
                onClick={handleAssign}
              >
                {busy ? 'Assigning...' : assignMode === 'batch' ? 'Confirm Bulk Assign' : 'Assign Student Fee'}
              </Button>
            </div>
          </div>

          {previewData && (
            <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3 text-xs text-slate-700">
              <p className="font-semibold text-blue-900">
                Bulk Assignment Preview — {previewData.feeStructure?.name} ({previewData.feeStructure?.structureCode})
              </p>
              <p className="mt-1">
                Eligible students: <strong>{previewData.eligibleCount}</strong> · Skipped (duplicate/out-of-scope):{' '}
                <strong>{previewData.skippedCount}</strong> · Per student:{' '}
                <strong>{formatCurrencyMinor(previewData.perStudentAmountMinor, previewData.feeStructure?.currency)}</strong> (
                {previewData.installmentsPerStudent} installment(s)) · Total New Obligation:{' '}
                <strong>{formatCurrencyMinor(previewData.totalNewObligationMinor, previewData.feeStructure?.currency)}</strong>
              </p>
            </div>
          )}
        </Card.Body>
      </Card>

      <Card>
        <Card.Header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Student Fee Obligations &amp; Outstanding Dues</h2>
            <p className="text-xs text-slate-500">Inspect immutable assigned obligations, balances, and request concessions.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput value={search} onChange={(e) => onSearchChange(e.target.value)} placeholder="Search student or fee..." className="w-56" />
            <Select
              label="Status"
              value={statusFilter}
              onChange={(e) => onStatusFilterChange(e.target.value)}
              options={[
                { value: '', label: 'All Statuses' },
                { value: 'pending', label: 'Pending' },
                { value: 'partially_paid', label: 'Partially Paid' },
                { value: 'overdue', label: 'Overdue' },
                { value: 'paid', label: 'Paid' },
                { value: 'waived', label: 'Waived' },
                { value: 'cancelled', label: 'Cancelled' },
              ]}
            />
          </div>
        </Card.Header>
        <Card.Body>
          {studentFees.length === 0 ? (
            <EmptyState
              headingLevel={3}
              title="No student fee assignments found"
              description="Assign an active fee structure to a student or batch above."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Student</TableHead>
                  <TableHead>Structure</TableHead>
                  <TableHead>Payable</TableHead>
                  <TableHead>Concession / Penalty</TableHead>
                  <TableHead>Paid / Outstanding</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {studentFees.map((fee) => {
                  const meta = STUDENT_FEE_STATUS_META[fee.status] || STUDENT_FEE_STATUS_META.pending;
                  const studentName = fee.studentId
                    ? `${fee.studentId.firstName || ''} ${fee.studentId.lastName || ''}`.trim()
                    : 'Student';
                  return (
                    <TableRow key={fee._id}>
                      <TableCell className="font-medium text-slate-900">
                        {studentName} <span className="text-xs text-slate-500">({fee.studentId?.admissionNumber})</span>
                      </TableCell>
                      <TableCell>{fee.feeSnapshot?.name || 'Fee'}</TableCell>
                      <TableCell>{formatCurrencyMinor(fee.payableAmountMinor, fee.currency)}</TableCell>
                      <TableCell className="text-xs">
                        -{formatCurrencyMinor(fee.concessionAmountMinor, fee.currency)} / +
                        {formatCurrencyMinor((fee.penaltyAmountMinor || 0) - (fee.waivedPenaltyMinor || 0), fee.currency)}
                      </TableCell>
                      <TableCell>
                        {formatCurrencyMinor(fee.paidAmountMinor, fee.currency)} /{' '}
                        <strong>{formatCurrencyMinor(fee.outstandingAmountMinor, fee.currency)}</strong>
                      </TableCell>
                      <TableCell>
                        <Badge variant={meta.variant}>{meta.label}</Badge>
                      </TableCell>
                      <TableCell>
                        <Button size="sm" variant="secondary" onClick={() => openFeeDetail(fee._id)}>
                          Manage
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </Card.Body>
      </Card>

      {selectedFeeDetail && (
        <Card>
          <Card.Header className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Fee Detail — {selectedFeeDetail.studentId?.firstName} {selectedFeeDetail.studentId?.lastName} (
                {selectedFeeDetail.feeSnapshot?.name})
              </h3>
              <p className="text-xs text-slate-500">
                Snapshot v{selectedFeeDetail.feeSnapshot?.version} · Original{' '}
                {formatCurrencyMinor(selectedFeeDetail.originalAmountMinor, selectedFeeDetail.currency)} · Outstanding{' '}
                {formatCurrencyMinor(selectedFeeDetail.outstandingAmountMinor, selectedFeeDetail.currency)}
              </p>
            </div>
            <div className="flex gap-2">
              {selectedFeeDetail.paidAmountMinor === 0 && selectedFeeDetail.status !== 'cancelled' && (
                <Button size="sm" variant="danger" disabled={busy} onClick={() => handleCancelFee(selectedFeeDetail._id)}>
                  Cancel Unpaid Fee
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => setSelectedFeeDetail(null)}>
                Close
              </Button>
            </div>
          </Card.Header>
          <Card.Body className="space-y-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>#</TableHead>
                  <TableHead>Installment</TableHead>
                  <TableHead>Principal</TableHead>
                  <TableHead>Net Penalty</TableHead>
                  <TableHead>Outstanding</TableHead>
                  <TableHead>Due Date</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(selectedFeeDetail.installments || []).map((inst) => {
                  const im = INSTALLMENT_STATUS_META[inst.status] || INSTALLMENT_STATUS_META.pending;
                  return (
                    <TableRow key={inst._id}>
                      <TableCell>{inst.installmentNumber}</TableCell>
                      <TableCell>{inst.label}</TableCell>
                      <TableCell>{formatCurrencyMinor(inst.amountMinor, selectedFeeDetail.currency)}</TableCell>
                      <TableCell>
                        {formatCurrencyMinor((inst.penaltyMinor || 0) - (inst.waivedPenaltyMinor || 0), selectedFeeDetail.currency)}
                      </TableCell>
                      <TableCell>{formatCurrencyMinor(inst.outstandingAmountMinor, selectedFeeDetail.currency)}</TableCell>
                      <TableCell>{formatDateShort(inst.dueDate)}</TableCell>
                      <TableCell>
                        <Badge variant={im.variant}>{im.label}</Badge>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>

            {selectedFeeDetail.status !== 'cancelled' && (
              <form onSubmit={handleRequestConcession} className="grid grid-cols-1 items-end gap-2 rounded-lg border border-slate-200 p-3 md:grid-cols-12">
                <div className="md:col-span-3">
                  <Select
                    label="Concession / Scholarship Type"
                    value={concessionType}
                    onChange={(e) => setConcessionType(e.target.value)}
                    options={[...CONCESSION_TYPE_OPTIONS]}
                  />
                </div>
                <div className="md:col-span-2">
                  {concessionType === 'concession_percentage' ? (
                    <Input label="Percentage (%)" type="number" step="0.01" min="0.01" max="100" value={concessionPct} onChange={(e) => setConcessionPct(e.target.value)} />
                  ) : (
                    <Input label="Amount (₹)" type="number" step="0.01" min="1" value={concessionAmountMajor} onChange={(e) => setConcessionAmountMajor(e.target.value)} />
                  )}
                </div>
                <div className="md:col-span-5">
                  <Input label="Reason" value={concessionReason} onChange={(e) => setConcessionReason(e.target.value)} placeholder="Scholarship or approved hardship reason" />
                </div>
                <div className="md:col-span-2">
                  <Button type="submit" size="sm" disabled={busy || !concessionReason}>
                    Request Approval
                  </Button>
                </div>
              </form>
            )}
          </Card.Body>
        </Card>
      )}
    </div>
  );
};
