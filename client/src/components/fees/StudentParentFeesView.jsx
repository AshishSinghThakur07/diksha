// client/src/components/fees/StudentParentFeesView.jsx
// Student & Linked Parent Self-Service Fee Dashboard (Module 36 Sprint 8).

import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Coins, Percent, Receipt, Wallet } from 'lucide-react';
import { Card, PageTitle } from '../ui';
import {
  Badge,
  EmptyState,
  Skeleton,
  StatCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../data-display';
import { Select } from '../forms';
import { Alert } from '../feedback';
import { CheckoutButton } from '../billing/CheckoutButton';
import { WorkspaceMark } from '../ui/WorkspaceMark';
import { useWorkspaceBrand } from '../../services/platformOperationsService';
import { startFeeCheckout } from '../../services/billingService';
import { getMyChildren } from '../../services/parentPortalService';
import { describeError, getChildStudentFees, getMyStudentFees } from '../../services/feeService';
import {
  INSTALLMENT_STATUS_META,
  STUDENT_FEE_STATUS_META,
  formatCurrencyMinor,
  formatDateShort,
} from '../../utils/feePresentation';

export const StudentParentFeesView = ({ isParent = false }) => {
  const { data: brand } = useWorkspaceBrand();
  const queryClient = useQueryClient();
  const [selectedChildId, setSelectedChildId] = useState('');

  const childrenQuery = useQuery({
    queryKey: ['fees-portal-children'],
    queryFn: getMyChildren,
    enabled: isParent,
  });

  const children = useMemo(() => childrenQuery.data?.children || [], [childrenQuery.data?.children]);

  useEffect(() => {
    if (isParent && children.length > 0 && !selectedChildId) {
      setSelectedChildId(children[0].id);
    }
  }, [isParent, children, selectedChildId]);

  const feeQuery = useQuery({
    queryKey: ['fees-portal-summary', isParent ? selectedChildId : 'me'],
    queryFn: () => (isParent ? getChildStudentFees(selectedChildId) : getMyStudentFees()),
    enabled: !isParent || Boolean(selectedChildId),
  });

  const data = feeQuery.data;
  const totals = data?.totals || {};
  const currency = data?.currency || 'INR';

  const handleRefresh = () => {
    queryClient.invalidateQueries({ queryKey: ['fees-portal-summary'] });
  };

  return (
    <div className="space-y-6">
      <PageTitle
        title={isParent ? 'Child Fee Payments & Dues' : 'My Fee Obligations & Dues'}
        subtitle="Track assigned fee totals, approved concessions, upcoming/overdue installments, and payment receipts."
        onRefresh={handleRefresh}
        refreshing={feeQuery.isFetching}
      />

      {isParent && (
        <Card>
          <Card.Body className="flex flex-wrap items-end gap-3">
            <Select
              label="Linked Child"
              value={selectedChildId}
              onChange={(e) => setSelectedChildId(e.target.value)}
              options={
                children.length > 0
                  ? children.map((c) => ({ value: c.id, label: `${c.fullName} (${c.admissionNumber})` }))
                  : [{ value: '', label: 'No linked students available' }]
              }
            />
          </Card.Body>
        </Card>
      )}

      {feeQuery.error && (
        <Alert variant="error" title="Could not load fee details">
          <p>{describeError(feeQuery.error).message}</p>
        </Alert>
      )}

      {feeQuery.isLoading ? (
        <Skeleton className="h-32 w-full rounded-xl" />
      ) : !data ? (
        <EmptyState
          headingLevel={2}
          title={isParent ? 'Select a linked child to view fee details' : 'No fee obligations assigned'}
          description="Assigned fees, approved scholarships, and installment schedules will appear here once issued."
        />
      ) : (
        <>
          <section aria-label="Fee Balance Overview">
            <h2 className="mb-3 text-base font-semibold text-slate-900">
              Fee Summary — {data.student?.firstName} {data.student?.lastName} ({data.student?.admissionNumber})
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6">
              <StatCard label="Total Assigned" value={formatCurrencyMinor(totals.originalAmountMinor, currency)} icon={Coins} />
              <StatCard label="Total Concessions" value={formatCurrencyMinor(totals.concessionAmountMinor, currency)} icon={Percent} />
              <StatCard label="Net Payable" value={formatCurrencyMinor(totals.payableAmountMinor, currency)} icon={Receipt} />
              <StatCard label="Paid So Far" value={formatCurrencyMinor(totals.paidAmountMinor, currency)} icon={CheckCircle2} />
              <StatCard label="Outstanding Balance" value={formatCurrencyMinor(totals.outstandingAmountMinor, currency)} icon={Wallet} />
              <StatCard label="Overdue Dues" value={totals.overdueInstallmentsCount ?? 0} icon={AlertTriangle} />
            </div>
          </section>

          <Card>
            <Card.Header>
              <h2 className="text-base font-semibold text-slate-900">Overdue &amp; Upcoming Installments</h2>
              <p className="text-xs text-slate-500">Scheduled payment due dates and late-fee balances</p>
            </Card.Header>
            <Card.Body>
              {(data.overdueInstallments || []).length + (data.upcomingInstallments || []).length === 0 ? (
                <EmptyState
                  headingLevel={3}
                  title="No pending installments"
                  description="There are no unpaid overdue or upcoming installments right now."
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Installment</TableHead>
                      <TableHead>Principal</TableHead>
                      <TableHead>Net Penalty</TableHead>
                      <TableHead>Outstanding</TableHead>
                      <TableHead>Due Date</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {[...(data.overdueInstallments || []), ...(data.upcomingInstallments || [])].map((inst) => {
                      const meta = INSTALLMENT_STATUS_META[inst.status] || INSTALLMENT_STATUS_META.pending;
                      const netPen = Math.max(0, (inst.penaltyMinor || 0) - (inst.waivedPenaltyMinor || 0));
                      return (
                        <TableRow key={inst._id}>
                          <TableCell className="font-medium text-slate-900">{inst.label}</TableCell>
                          <TableCell>{formatCurrencyMinor(inst.amountMinor, currency)}</TableCell>
                          <TableCell>{formatCurrencyMinor(netPen, currency)}</TableCell>
                          <TableCell className="font-semibold">{formatCurrencyMinor(inst.outstandingAmountMinor, currency)}</TableCell>
                          <TableCell>{formatDateShort(inst.dueDate)}</TableCell>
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
            <Card.Body>
              <h2 className="mb-3 text-base font-semibold text-slate-900">Recent confirmed payments</h2>
              {brand && data.recentPayments?.length > 0 && <div className="mb-3 flex items-center gap-2 text-sm font-medium text-muted">
                <WorkspaceMark brand={brand} className="h-7 w-7 text-xs" />{brand.displayName}
              </div>}
              {data.recentPayments?.length ? (
                <ul className="divide-y divide-slate-200">
                  {data.recentPayments.map((payment) => (
                    <li key={payment._id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                      <span>{payment.receiptNumber} · {formatDateShort(payment.receivedAt)}</span>
                      <span>{formatCurrencyMinor(payment.amountMinor, payment.currency)}
                        {payment.refundedAmountMinor > 0 && ` (${formatCurrencyMinor(payment.refundedAmountMinor, payment.currency)} refunded)`}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-slate-600">No confirmed payments yet.</p>}
            </Card.Body>
          </Card>

          <Card>
            <Card.Header>
              <h2 className="text-base font-semibold text-slate-900">Assigned Fee History</h2>
              <p className="text-xs text-slate-500">Snapshot fee terms across academic sessions</p>
            </Card.Header>
            <Card.Body>
              {(data.fees || []).length === 0 ? (
                <EmptyState headingLevel={3} title="No assigned fees" description="No active fee obligations exist yet." />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Fee Plan</TableHead>
                      <TableHead>Session</TableHead>
                      <TableHead>Original</TableHead>
                      <TableHead>Concession</TableHead>
                      <TableHead>Net Payable</TableHead>
                      <TableHead>Outstanding</TableHead>
                      <TableHead>Status</TableHead>
                      {data.checkoutAvailable && <TableHead>Payment</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(data.fees || []).map((fee) => {
                      const meta = STUDENT_FEE_STATUS_META[fee.status] || STUDENT_FEE_STATUS_META.pending;
                      return (
                        <TableRow key={fee._id}>
                          <TableCell className="font-medium text-slate-900">{fee.feeSnapshot?.name || 'Fee'}</TableCell>
                          <TableCell>{fee.academicSessionId?.name || '—'}</TableCell>
                          <TableCell>{formatCurrencyMinor(fee.originalAmountMinor, fee.currency)}</TableCell>
                          <TableCell>{formatCurrencyMinor(fee.concessionAmountMinor, fee.currency)}</TableCell>
                          <TableCell>{formatCurrencyMinor(fee.payableAmountMinor, fee.currency)}</TableCell>
                          <TableCell className="whitespace-nowrap font-semibold tabular-nums">{formatCurrencyMinor(fee.outstandingAmountMinor, fee.currency)}</TableCell>
                          <TableCell>
                            <Badge variant={meta.variant}>{meta.label}</Badge>
                          </TableCell>
                          {data.checkoutAvailable && <TableCell>
                            {fee.outstandingAmountMinor > 0 && fee.currency === 'INR' && (
                              <CheckoutButton start={() => startFeeCheckout(fee._id, isParent ? selectedChildId : undefined)} />
                            )}
                          </TableCell>}
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </Card.Body>
          </Card>
        </>
      )}
    </div>
  );
};
