import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card } from '../ui';
import { Input } from '../forms';
import { listPaymentReview, recordVerifiedRefund } from '../../services/billingService';
import { describeError } from '../../utils/describeError';
import { formatCurrencyMinor, formatDateShort } from '../../utils/feePresentation';

const REASONS = {
  ADDITIONAL_CAPTURE: 'Additional capture on the same checkout',
  QUOTE_MISMATCH: 'Captured amount or currency differs from the checkout',
  FEE_CHANGED: 'Fee record changed',
  STALE_INVOICE: 'Subscription period changed',
  OVERPAYMENT_NOT_ALLOWED: 'Outstanding fee balance changed',
  ALLOCATION_MISMATCH: 'The installment schedule changed',
};

function RefundForm({ kind, instituteId, capture, onRecorded }) {
  const refund = useMutation({
    mutationFn: (reference) => recordVerifiedRefund(kind, instituteId, capture, reference),
    onSuccess: onRecorded,
  });
  return (
    <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(event) => {
      event.preventDefault();
      refund.mutate(String(new FormData(event.currentTarget).get('reference')).trim());
    }}>
      <Input label="Processed Razorpay refund ID" name="reference" required pattern="rfnd_[A-Za-z0-9]+" maxLength={65} />
      <Button size="sm" type="submit" variant="secondary" disabled={refund.isPending}>{refund.isPending ? 'Verifying…' : 'Verify refund'}</Button>
      {refund.error && <p role="alert" className="w-full text-sm text-red-700">{describeError(refund.error).message}</p>}
    </form>
  );
}

export function GatewayReviewPanel({ kind, instituteId }) {
  const client = useQueryClient();
  const key = ['gateway-review', kind, instituteId];
  const query = useQuery({ queryKey: key, queryFn: () => listPaymentReview(kind, instituteId) });
  function refresh() {
    client.invalidateQueries({ queryKey: key });
    if (kind === 'saas') client.invalidateQueries({ queryKey: ['saas-invoices', instituteId] });
  }

  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold text-slate-900">Payments to reconcile</h2>
      <Card>
        <Card.Body>
          {query.isPending && <p role="status">Loading captures…</p>}
          {query.error && <p role="alert" className="text-sm text-red-700">{describeError(query.error).message}</p>}
          {query.data?.length === 0 && <p className="text-sm text-slate-600">No captures need review.</p>}
          {query.data?.length > 0 && (
            <>
              <p className="text-sm text-slate-600">Find the payment in the matching Razorpay account. After a full refund is processed there, verify its refund ID here.</p>
              <ul className="mt-4 divide-y divide-slate-200">
                {query.data.map((capture) => (
                  <li className="py-4" key={`${capture.checkoutId}-${capture.paymentReference}`}>
                    <p className="font-medium tabular-nums text-ink">{formatCurrencyMinor(capture.amountMinor, capture.currency)} · {formatDateShort(capture.capturedAt)}</p>
                    <p className="text-sm text-slate-600">{REASONS[capture.reason] || 'The ledger could not accept this capture.'}</p>
                    <p className="break-all text-xs text-slate-600">Payment {capture.paymentReference} · {capture.feeId ? `Fee ${capture.feeId}` : `Invoice ${capture.invoiceId}`}</p>
                    <RefundForm kind={kind} instituteId={instituteId} capture={capture} onRecorded={refresh} />
                  </li>
                ))}
              </ul>
            </>
          )}
          <Button className="mt-3" variant="secondary" size="sm" onClick={refresh} disabled={query.isFetching}>Refresh captures</Button>
        </Card.Body>
      </Card>
    </section>
  );
}
