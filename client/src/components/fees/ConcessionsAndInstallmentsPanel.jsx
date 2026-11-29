// client/src/components/fees/ConcessionsAndInstallmentsPanel.jsx
// Admin Installment Due Monitor, Idempotent Late-Fee Evaluation, Waivers & Concession Approval Queue (Module 36 Sprint 7).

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
import { Alert } from '../feedback';
import {
  approveConcession,
  describeError,
  evaluateBatchLateFees,
  evaluateInstallmentLateFee,
  rejectConcession,
  waiveInstallmentLateFee,
} from '../../services/feeService';
import {
  ADJUSTMENT_STATUS_META,
  INSTALLMENT_STATUS_META,
  formatCurrencyMinor,
  formatDateShort,
} from '../../utils/feePresentation';

export const ConcessionsAndInstallmentsPanel = ({
  overdueInstallments = [],
  upcomingInstallments = [],
  adjustments = [],
  canApproveConcessions = false,
  onChanged,
}) => {
  const [busyId, setBusyId] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const runAction = async (key, fn, msg) => {
    setErrorMsg('');
    setInfoMsg('');
    setBusyId(key);
    try {
      const res = await fn();
      if (typeof msg === 'function') setInfoMsg(msg(res));
      else if (msg) setInfoMsg(msg);
      onChanged?.();
    } catch (err) {
      setErrorMsg(describeError(err).message);
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="space-y-6">
      {errorMsg && (
        <Alert variant="error" title="Action Failed">
          <p>{errorMsg}</p>
        </Alert>
      )}
      {infoMsg && (
        <Alert variant="success" title="Updated">
          <p>{infoMsg}</p>
        </Alert>
      )}

      <Card>
        <Card.Header className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Overdue Installments &amp; Late Fees</h2>
            <p className="text-xs text-slate-500">Deterministic idempotent late-fee assessment and penalty waivers.</p>
          </div>
          <Button
            size="sm"
            variant="secondary"
            disabled={busyId === 'batch-late'}
            onClick={() =>
              runAction(
                'batch-late',
                evaluateBatchLateFees,
                (r) => `Evaluated ${r.evaluatedCount} overdue installments; applied late fee to ${r.appliedCount}.`
              )
            }
          >
            Run Late-Fee Check
          </Button>
        </Card.Header>
        <Card.Body>
          {overdueInstallments.length === 0 ? (
            <EmptyState headingLevel={3} title="No overdue installments" description="All scheduled installments are within due dates or paid." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Student</TableHead>
                  <TableHead>Fee / Tranche</TableHead>
                  <TableHead>Due Date</TableHead>
                  <TableHead>Principal / Net Penalty</TableHead>
                  <TableHead>Outstanding</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {overdueInstallments.map((inst) => {
                  const meta = INSTALLMENT_STATUS_META[inst.status] || INSTALLMENT_STATUS_META.overdue;
                  const netPenalty = (inst.penaltyMinor || 0) - (inst.waivedPenaltyMinor || 0);
                  const currency = inst.studentFeeId?.currency || 'INR';
                  return (
                    <TableRow key={inst._id}>
                      <TableCell className="font-medium text-slate-900">
                        {inst.studentId?.firstName} {inst.studentId?.lastName} ({inst.studentId?.admissionNumber})
                      </TableCell>
                      <TableCell>
                        {inst.studentFeeId?.feeSnapshot?.name} · #{inst.installmentNumber}
                      </TableCell>
                      <TableCell>{formatDateShort(inst.dueDate)}</TableCell>
                      <TableCell>
                        {formatCurrencyMinor(inst.amountMinor, currency)} / +{formatCurrencyMinor(netPenalty, currency)}
                      </TableCell>
                      <TableCell className="font-semibold">{formatCurrencyMinor(inst.outstandingAmountMinor, currency)}</TableCell>
                      <TableCell>
                        <Badge variant={meta.variant}>{meta.label}</Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex gap-1.5">
                          {!inst.lateFeeRuleKey && (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busyId === inst._id}
                              onClick={() =>
                                runAction(
                                  inst._id,
                                  () => evaluateInstallmentLateFee(inst._id),
                                  (r) => (r.applied ? 'Late fee applied.' : `Skipped (${r.reason}).`)
                                )
                              }
                            >
                              Apply Late Fee
                            </Button>
                          )}
                          {netPenalty > 0 && (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={busyId === inst._id}
                              onClick={() =>
                                runAction(
                                  inst._id,
                                  () => waiveInstallmentLateFee(inst._id, { reason: 'Authorized admin penalty waiver' }),
                                  'Late fee penalty waived.'
                                )
                              }
                            >
                              Waive Penalty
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

      <Card>
        <Card.Header>
          <h2 className="text-base font-semibold text-slate-900">Upcoming Installments (Next 30 Days)</h2>
          <p className="text-xs text-slate-500">Scheduled dues maturing within the next month.</p>
        </Card.Header>
        <Card.Body>
          {upcomingInstallments.length === 0 ? (
            <EmptyState headingLevel={3} title="No upcoming installments due soon" description="Upcoming installments within 30 days will appear here." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Student</TableHead>
                  <TableHead>Fee / Tranche</TableHead>
                  <TableHead>Due Date</TableHead>
                  <TableHead>Outstanding</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {upcomingInstallments.map((inst) => {
                  const meta = INSTALLMENT_STATUS_META[inst.status] || INSTALLMENT_STATUS_META.pending;
                  return (
                    <TableRow key={inst._id}>
                      <TableCell className="font-medium text-slate-900">
                        {inst.studentId?.firstName} {inst.studentId?.lastName} ({inst.studentId?.admissionNumber})
                      </TableCell>
                      <TableCell>
                        {inst.studentFeeId?.feeSnapshot?.name} · #{inst.installmentNumber}
                      </TableCell>
                      <TableCell>{formatDateShort(inst.dueDate)}</TableCell>
                      <TableCell>{formatCurrencyMinor(inst.outstandingAmountMinor, inst.studentFeeId?.currency || 'INR')}</TableCell>
                      <TableCell>
                        <Badge variant={meta.variant}>{meta.label}</Badge>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </Card.Body>
      </Card>

      <Card>
        <Card.Header>
          <h2 className="text-base font-semibold text-slate-900">Concession Approvals &amp; Adjustment Audit Log</h2>
          <p className="text-xs text-slate-500">Maker-checker queue for concessions, scholarships, discounts, late fees, and waivers.</p>
        </Card.Header>
        <Card.Body>
          {adjustments.length === 0 ? (
            <EmptyState headingLevel={3} title="No fee adjustments recorded" description="Concession requests and penalty evaluations will populate this audit log." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Student</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {adjustments.map((adj) => {
                  const meta = ADJUSTMENT_STATUS_META[adj.approvalStatus] || ADJUSTMENT_STATUS_META.pending;
                  const currency = adj.studentFeeId?.currency || 'INR';
                  return (
                    <TableRow key={adj._id}>
                      <TableCell className="font-medium text-slate-900">
                        {adj.studentId?.firstName} {adj.studentId?.lastName} ({adj.studentId?.admissionNumber})
                      </TableCell>
                      <TableCell>{adj.adjustmentType.replace(/_/g, ' ')}</TableCell>
                      <TableCell>{formatCurrencyMinor(adj.amountMinor, currency)}</TableCell>
                      <TableCell className="max-w-xs truncate">{adj.reason}</TableCell>
                      <TableCell>
                        <Badge variant={meta.variant}>{meta.label}</Badge>
                      </TableCell>
                      <TableCell>
                        {adj.approvalStatus === 'pending' && canApproveConcessions ? (
                          <div className="flex gap-1.5">
                            <Button
                              size="sm"
                              disabled={busyId === adj._id}
                              onClick={() => runAction(adj._id, () => approveConcession(adj._id), 'Concession approved and applied.')}
                            >
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              disabled={busyId === adj._id}
                              onClick={() =>
                                runAction(adj._id, () => rejectConcession(adj._id, 'Rejected by institute owner'), 'Concession rejected.')
                              }
                            >
                              Reject
                            </Button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500">{formatDateShort(adj.approvedAt || adj.rejectedAt || adj.createdAt)}</span>
                        )}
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
