import { Link } from 'react-router-dom';
import { BookOpen, LifeBuoy, LockKeyhole } from 'lucide-react';
import { AppearanceControl } from '../components/ui/AppearanceControl';
import { useOperations } from '../services/platformOperationsService';

export default function SupportPage() {
  const { data } = useOperations('/public/support', undefined, { staleTime: 300_000 });
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4 sm:px-8">
          <Link className="focus-ring rounded font-semibold" to="/">DIKSHA</Link>
          <AppearanceControl />
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-6 px-5 py-12 sm:px-8 sm:py-16">
        <div className="max-w-2xl">
          <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">DIKSHA support</h1>
          <p className="mt-3 text-base leading-relaxed text-muted">Find help with signing in, your institute workspace, and subscription questions.</p>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <section className="ops-panel p-5 sm:p-6">
            <LockKeyhole className="text-[var(--signal-blue)]" aria-hidden="true" />
            <h2 className="mt-3 text-lg font-semibold">Account access</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">Use password recovery or check with your institute administrator that your account is active.</p>
            <Link className="ops-link focus-ring mt-4" to="/auth/forgot-password">Reset password</Link>
          </section>
          <section className="ops-panel p-5 sm:p-6">
            <BookOpen className="text-[var(--signal-violet)]" aria-hidden="true" />
            <h2 className="mt-3 text-lg font-semibold">Classes and fees</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">Contact your institute for timetable corrections, student records, assessments, or fee receipts.</p>
          </section>
          <section className="ops-panel p-5 sm:p-6">
            <LifeBuoy className="text-[var(--signal-teal)]" aria-hidden="true" />
            <h2 className="mt-3 text-lg font-semibold">Institute subscriptions</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">Owners can review plans, invoices, and subscription status from the institute dashboard.</p>
            {data?.email && <a href={`mailto:${data.email}`} className="ops-link focus-ring mt-4">Email DIKSHA support</a>}
          </section>
        </div>
      </main>
    </div>
  );
}
