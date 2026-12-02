import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card } from '../ui';
import { Input, Select, Textarea } from '../forms';
import { CheckoutButton } from './CheckoutButton';
import { downloadInvoice, issueInvoice, listInvoices, startInvoiceCheckout, voidInvoice } from '../../services/billingService';
import { describeError } from '../../utils/describeError';
import { formatCurrencyMinor, formatDateShort } from '../../utils/feePresentation';

const GST_STATES = Object.entries({
  '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand',
  '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh', 10: 'Bihar', 11: 'Sikkim',
  12: 'Arunachal Pradesh', 13: 'Nagaland', 14: 'Manipur', 15: 'Mizoram', 16: 'Tripura', 17: 'Meghalaya',
  18: 'Assam', 19: 'West Bengal', 20: 'Jharkhand', 21: 'Odisha', 22: 'Chhattisgarh', 23: 'Madhya Pradesh',
  24: 'Gujarat', 26: 'Dadra and Nagar Haveli and Daman and Diu', 27: 'Maharashtra', 29: 'Karnataka', 30: 'Goa',
  31: 'Lakshadweep', 32: 'Kerala', 33: 'Tamil Nadu', 34: 'Puducherry', 35: 'Andaman and Nicobar Islands',
  36: 'Telangana', 37: 'Andhra Pradesh', 38: 'Ladakh',
}).map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));

function IssueInvoiceForm({ instituteId, refresh }) {
  const issue = useMutation({ mutationFn: (buyer) => issueInvoice(buyer, instituteId), onSuccess: refresh });
  return (
    <form className="mt-5 grid max-w-xl gap-3" onSubmit={(event) => {
      event.preventDefault();
      const { address, gstin, stateCode } = Object.fromEntries(new FormData(event.currentTarget));
      issue.mutate({ address, gstin, stateCode });
    }}>
      <h3 className="font-semibold text-slate-900">Prepare a renewal invoice</h3>
      <Select label="Billing state" name="stateCode" required options={[{ value: '', label: 'Select a state' }, ...GST_STATES]} />
      <Textarea label="Billing address" name="address" required rows={2} minLength={5} maxLength={500} />
      <Input label="GSTIN (optional)" name="gstin" maxLength={15} className="uppercase" />
      <div><Button type="submit" disabled={issue.isPending}>{issue.isPending ? 'Preparing…' : 'Prepare invoice'}</Button></div>
      {issue.error && <p role="alert" className="text-sm text-red-700">{describeError(issue.error).message}</p>}
    </form>
  );
}

function InvoiceRow({ invoice, instituteId, canPay, refresh }) {
  const download = useMutation({ mutationFn: () => downloadInvoice(invoice, instituteId) });
  const voiding = useMutation({ mutationFn: () => voidInvoice(invoice.id, instituteId), onSuccess: refresh });
  const displayStatus = invoice.checkoutStatus === 'needs_review' ? 'Payment under review' :
    ({ open: 'Awaiting payment', paid: 'Paid', void: 'Voided' })[invoice.status];
  return (
    <li className="flex flex-wrap items-start justify-between gap-4 py-4">
      <div className="min-w-0">
        <p className="break-words font-semibold text-ink">{invoice.planName} · {invoice.interval} renewal</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
          {invoice.number || 'Renewal quote'} · {formatDateShort(invoice.paidAt || invoice.createdAt)}
          <span className="rounded-full border border-line bg-canvas px-2 py-0.5 text-xs font-medium text-ink">{displayStatus}</span>
        </p>
        <p className="mt-1.5 text-sm"><strong className="font-semibold tabular-nums text-ink">{formatCurrencyMinor(invoice.totalMinor, invoice.currency)}</strong> <span className="text-muted">including GST</span></p>
        {invoice.serviceEnd && <p className="text-xs text-slate-600">Renewed through {formatDateShort(invoice.serviceEnd)}</p>}
      </div>
      <div className="flex flex-wrap items-start gap-2">
        {invoice.status === 'paid' && <Button size="sm" variant="secondary" onClick={() => download.mutate()} disabled={download.isPending}>Download PDF</Button>}
        {canPay && <CheckoutButton start={() => startInvoiceCheckout(invoice.id, instituteId)} label="Pay invoice" />}
        {instituteId && invoice.status === 'open' && !invoice.checkoutStatus && (
          <Button size="sm" variant="secondary" onClick={() => voiding.mutate()} disabled={voiding.isPending}>Void open invoice</Button>
        )}
        {(download.error || voiding.error) && <p role="alert" className="text-sm text-red-700">{describeError(download.error || voiding.error).message}</p>}
      </div>
    </li>
  );
}

export function SaasBillingPanel({ instituteId, subscription, onRefresh }) {
  const queryClient = useQueryClient();
  const key = ['saas-invoices', instituteId];
  const query = useQuery({ queryKey: key, queryFn: () => listInvoices(instituteId) });
  const refresh = () => queryClient.invalidateQueries({ queryKey: key });
  const currentPeriod = subscription?.currentPeriodEnd;
  const eligible = subscription?.isCurrent && ['active', 'past_due'].includes(subscription.status) &&
    !subscription.cancelAtPeriodEnd && currentPeriod && subscription.plan?.priceMinor > 0 && subscription.plan.currency === 'INR';
  const isCurrentInvoice = (invoice) => invoice.status === 'open' && invoice.planId === subscription?.plan?.id && invoice.quotedPeriodEnd === currentPeriod;
  const currentInvoice = query.data?.invoices.some(isCurrentInvoice);

  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold text-slate-900">Subscription billing</h2>
      <Card>
        <Card.Body>
          {query.isPending && <p role="status">Loading invoices…</p>}
          {query.error && <p role="alert" className="text-sm text-red-700">{describeError(query.error).message}</p>}
          {query.data?.invoices.length === 0 && <p className="text-sm text-slate-600">No subscription invoices yet.</p>}
          {query.data?.invoices.length > 0 && (
            <ul className="divide-y divide-slate-200">
              {query.data.invoices.map((invoice) => (
                <InvoiceRow key={invoice.id} {...{ invoice, instituteId, refresh }}
                  canPay={!instituteId && eligible && query.data.checkoutAvailable && isCurrentInvoice(invoice) &&
                    invoice.checkoutStatus !== 'needs_review'} />
              ))}
            </ul>
          )}
          {eligible && query.data?.canIssue && !currentInvoice && <IssueInvoiceForm instituteId={instituteId} refresh={refresh} />}
          {eligible && query.data && !query.data.checkoutAvailable && <p className="mt-3 text-sm text-slate-600">Online renewal checkout is unavailable for now.</p>}
          <Button className="mt-4" size="sm" variant="secondary" disabled={query.isFetching} onClick={() => { refresh(); onRefresh?.(); }}>
            Refresh billing
          </Button>
        </Card.Body>
      </Card>
    </section>
  );
}
