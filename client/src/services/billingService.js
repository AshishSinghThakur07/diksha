import api from './api';

const scope = (instituteId) => (instituteId ? { headers: { 'X-Institute-Id': instituteId } } : {});
const saas = '/saas-billing/invoices';

export const startFeeCheckout = async (feeId, studentId) =>
  (await api.post(`/fee-checkouts/${feeId}/checkout`, studentId ? { studentId } : {})).data.data;

export const listInvoices = async (instituteId) => (await api.get(saas, scope(instituteId))).data.data;
export const issueInvoice = async (buyer, instituteId) => (await api.post(saas, buyer, scope(instituteId))).data.data;
export const startInvoiceCheckout = async (id, instituteId) => (await api.post(`${saas}/${id}/checkout`, {}, scope(instituteId))).data.data;
export const voidInvoice = async (id, instituteId) => (await api.post(`${saas}/${id}/void`, {}, scope(instituteId))).data.data;

export async function downloadInvoice(invoice, instituteId) {
  const { data } = await api.get(`${saas}/${invoice.id}/pdf`, { ...scope(instituteId), responseType: 'blob' });
  const url = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${invoice.number.replaceAll('/', '-')}.pdf`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const review = (kind) => kind === 'fees' ? '/fee-checkouts/review' : '/saas-billing/review';
export const listPaymentReview = async (kind, instituteId) => (await api.get(review(kind), scope(instituteId))).data.data;
export const recordVerifiedRefund = (kind, instituteId, capture, refundReference) =>
  api.post(`${review(kind)}/${capture.checkoutId}/${capture.paymentReference}/refund`, { refundReference }, scope(instituteId));
