import { useMutation } from '@tanstack/react-query';
import { Button } from '../ui';
import { describeError } from '../../utils/describeError';

export function CheckoutButton({ start, label = 'Pay online' }) {
  const checkout = useMutation({ mutationFn: start });
  const active = checkout.data && new Date(checkout.data.expiresAt) > new Date();

  if (active) {
    return (
      <div className="space-y-1">
        <a className="inline-flex min-h-10 items-center text-sm font-semibold text-primary-700 underline" href={checkout.data.url} target="_blank" rel="noopener noreferrer">
          Open Razorpay (new tab)
        </a>
        <p className="text-xs text-slate-600">Refresh this page after paying to see the confirmed balance.</p>
      </div>
    );
  }
  return (
    <div className="space-y-1">
      <Button size="sm" onClick={() => checkout.mutate()} disabled={checkout.isPending}>{checkout.isPending ? 'Preparing checkout…' : label}</Button>
      {checkout.error && <p role="alert" className="text-xs text-red-700">{describeError(checkout.error).message}</p>}
    </div>
  );
}
