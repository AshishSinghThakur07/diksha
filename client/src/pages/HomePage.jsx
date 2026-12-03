import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, Bell, BookOpen, CalendarDays, ChevronDown, ClipboardCheck, FileText, GraduationCap, LayoutGrid,
  ListChecks, Menu, Receipt, ShieldCheck, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AppearanceControl } from '../components/ui/AppearanceControl';
import { WorkspaceMark } from '../components/ui/WorkspaceMark';
import { usePublicBrand } from '../services/platformOperationsService';
import { MotionEntrance } from '../components/ui/MotionEntrance';
import { Tabs, tabId, tabPanelId } from '../components/ui/Tabs';
import './marketing.css';

const NAV = [['#workspace', 'Workspace'], ['#features', 'Features'], ['#faq', 'FAQ']];
const wrapper = 'mx-auto w-full max-w-6xl px-5 sm:px-8';
const linkStyle = 'rounded px-1 text-sm font-medium text-muted hover:text-ink focus-ring';
const cta = 'inline-flex min-h-11 items-center justify-center rounded-[var(--ui-radius-control)] px-5 py-2.5 text-sm font-semibold transition-colors focus-ring';
const solid = `${cta} marketing-action`;
const outline = `${cta} border border-line bg-surface text-ink hover:bg-canvas`;

const previews = {
  academics: { label: 'Academics', icon: CalendarDays, title: 'Upcoming sessions', intro: 'Class schedules connect tutors, rooms and batches.', caption: 'Day', items: [
    ['Mathematics', 'Foundation batch · Room A', 'Monday', 'Scheduled'],
    ['Physics', 'Senior batch · Room B', 'Tuesday', 'Scheduled'],
    ['Revision session', 'Foundation batch · Room A', 'Friday', 'Scheduled'],
  ] },
  learning: { label: 'Learning', icon: BookOpen, title: 'Study materials', intro: 'Published materials are organized by subject and chapter.', caption: 'Type', items: [
    ['Algebra practice', 'Mathematics · Linear equations', 'PDF', 'Published'],
    ['Motion and forces', 'Physics · Fundamentals', 'Link', 'Published'],
    ['Revision checklist', 'Mathematics · Exam preparation', 'PDF', 'Published'],
  ] },
  finance: { label: 'Fees', icon: Receipt, title: 'Fee records', intro: 'Fee status shows what is due and what has been confirmed.', caption: 'Fee type', items: [
    ['Foundation tuition', 'Foundation batch', 'Tuition', 'Due'],
    ['Senior tuition', 'Senior batch', 'Tuition', 'Paid'],
    ['Learning materials', 'Foundation batch', 'Materials', 'Paid'],
  ] },
};

const FEATURES = [
  [Users, 'People and batches', 'Manage branches, admissions, teachers and guardian links. Keep batch membership connected to the right people.'],
  [CalendarDays, 'Schedules and attendance', 'Publish timetables, record class attendance and review trends from recorded sessions.'],
  [BookOpen, 'Materials and assignments', 'Share lessons by subject, collect submissions and give feedback. Students can save supported PDFs for offline study.'],
  [ClipboardCheck, 'Assessments and results', 'Build quizzes and exams from a question bank. Review responses and publish results when they’re ready.'],
  [Bell, 'Announcements and discussions', 'Send updates to the right audience and keep class discussions with the batch.'],
  [Receipt, 'Fees and receipts', 'Track dues, installments, concessions and confirmed payments. Online checkout is available for configured institutes.'],
];

const featureColors = ['orchid', 'sky', 'mint', 'peach', 'pink', 'lemon'];
const previewStatusTones = { Scheduled: 'blue', Published: 'violet', Paid: 'teal', Due: 'amber' };

const ROLES = [
  ['Owners and administrators', 'Set up branches and batches, manage users and review academic and fee activity.'],
  ['Teachers', 'Work from assigned batches to mark attendance, share material and assess progress.'],
  ['Students', 'Open your timetable and materials, submit assignments and view published results.'],
  ['Parents', 'Follow your linked child’s schedule, published results, assigned work and fee records.'],
];

const FAQ = [
  ['Who is DIKSHA for?', 'DIKSHA is designed for coaching institutes in India. Institute owners set up the workspace and give staff, students and guardians access to their work.'],
  ['Can I manage more than one branch?', 'Yes. Institute administrators can configure branches and grant appropriate branch access to staff. Branch limits depend on your plan.'],
  ['What can students use offline?', 'Students can save supported PDFs from the learning library for offline study. Other actions, such as submitting an assessment, depend on their connection and the assessment’s rules.'],
  ['How do online fee payments work?', 'For configured institutes, eligible students or linked guardians can open Razorpay checkout from Fees. The balance and receipt update after the payment is confirmed.'],
];

function Mark() {
  return (
    <Link to="/" aria-label="DIKSHA home" className="inline-flex shrink-0 items-center gap-2 rounded-md focus-ring">
      <span className="marketing-action grid h-8 w-8 place-items-center rounded-[0.6rem] text-sm font-bold" aria-hidden="true">D</span>
      <span className="text-base font-bold tracking-tight text-ink">DIKSHA</span>
    </Link>
  );
}

function ProductPreview() {
  const [mode, setMode] = useState('academics');
  const current = previews[mode];
  const tabs = Object.entries(previews).map(([id, item]) => ({ id, label: item.label }));
  const CurrentIcon = current.icon;
  return (
    <section id="workspace" aria-label="Interactive workspace preview" className="scroll-mt-24">
      <div className="overflow-hidden rounded-2xl border border-line bg-surface text-left shadow-elevated">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-6">
          <span className="flex items-center gap-2 text-sm font-semibold text-ink">
            <span className="ops-signal tone-violet grid h-7 w-7 place-items-center rounded-lg"><LayoutGrid size={15} aria-hidden="true" /></span>
            Workspace preview
          </span>
          <span className="text-xs text-muted">Illustrative data</span>
        </div>
        <div className="min-w-0">
          <div className="min-w-0 px-4 py-4 sm:px-6">
            <Tabs tabs={tabs} value={mode} onChange={setMode} idPrefix="product-preview" label="Workspace examples" />
            <div role="tabpanel" id={tabPanelId('product-preview', mode)} aria-labelledby={tabId('product-preview', mode)} tabIndex={0} className="rounded-md pt-5 focus-ring">
              <div className="mb-4 flex items-start gap-3">
                <span className="marketing-tint marketing-accent grid h-9 w-9 shrink-0 place-items-center rounded-lg"><CurrentIcon aria-hidden="true" size={17} /></span>
                <div>
                  <h2 className="text-lg font-semibold text-ink">{current.title}</h2>
                  <p className="text-sm text-muted">{current.intro}</p>
                </div>
              </div>
              <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line">
                {current.items.map(([title, description, meta, status]) => (
                  <li key={title} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_5rem_5.5rem] sm:px-4">
                    <div className="min-w-0"><p className="text-sm font-medium text-ink">{title}</p><p className="text-xs text-muted">{description}</p></div>
                    <span className="hidden text-xs text-muted sm:block"><span className="sr-only">{current.caption}: </span>{meta}</span>
                    <span className={`ops-signal tone-${previewStatusTones[status]} justify-self-start rounded-full px-2 py-1 text-xs font-medium`}>{status}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function HomePage() {
  const { data: brand, isPending } = usePublicBrand();
  const { user } = useAuth();
  if (isPending) return <main className="grid min-h-screen place-items-center text-sm text-muted" aria-busy="true">Loading workspace…</main>;
  if (!brand) return <MarketingHome />;
  return (
    <main className="grid min-h-screen place-items-center bg-canvas px-4">
      <section className="ops-panel w-full max-w-lg p-8 sm:p-12">
        <WorkspaceMark brand={brand} className="mb-6 h-14 w-14 text-xl" />
        <p className="text-sm font-medium text-muted">Institute workspace</p>
        <h1 className="mt-2 break-words text-4xl font-semibold tracking-tight">{brand.displayName}</h1>
        <p className="mt-4 text-muted">Access your classes, assignments, and institute updates.</p>
        <Link className="ops-link mt-7" to={user ? '/dashboard' : '/auth/login'}>{user ? 'Open dashboard' : 'Sign in to your workspace'}</Link>
      </section>
    </main>
  );
}

function MarketingHome() {
  const { user, logout } = useAuth();
  const startPath = user ? '/dashboard' : '/auth/signup';
  const startText = user ? 'Open dashboard' : 'Set up your institute';
  return (
    <div className="marketing min-h-screen bg-canvas text-ink">
      <a href="#home-main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-surface focus:p-3 focus-ring">Skip to content</a>
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-sm">
        <div className={`${wrapper} flex min-h-16 flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2.5`}>
          <Mark />
          <nav aria-label="Primary" className="hidden items-center gap-5 md:flex">
            {NAV.map(([href, label]) => <a key={href} href={href} className={linkStyle}>{label}</a>)}
          </nav>
          <div className="flex items-center gap-2 sm:gap-3">
            <AppearanceControl />
            {user ? <Link to="/account/profile" className={`${linkStyle} hidden sm:inline`}>Profile</Link> : <Link to="/auth/login" className={`${linkStyle} hidden sm:inline`}>Sign in</Link>}
            <Link to={startPath} className={`${solid} hidden lg:inline-flex`}>{startText}</Link>
            <details className="relative md:hidden" onKeyDown={(event) => {
              if (event.key === 'Escape' && event.currentTarget.open) {
                event.currentTarget.open = false;
                event.currentTarget.querySelector('summary')?.focus();
              }
            }}>
              <summary aria-label="Navigation menu" className="grid h-9 w-9 cursor-pointer list-none place-items-center rounded-lg border border-line bg-surface focus-ring [&::-webkit-details-marker]:hidden"><Menu aria-hidden="true" size={19} /></summary>
              <nav aria-label="Mobile" className="absolute right-0 mt-2 grid w-48 gap-1 rounded-xl border border-line bg-surface p-2 shadow-elevated"
                onClick={(event) => { if (event.target.closest('a, button')) event.currentTarget.parentElement.open = false; }}>
                {NAV.map(([href, label]) => <a key={href} href={href} className="rounded-md p-2 text-sm font-medium hover:bg-canvas focus-ring">{label}</a>)}
                <Link to={user ? '/account/profile' : '/auth/login'} className="rounded-md p-2 text-sm font-medium hover:bg-canvas focus-ring">{user ? 'Profile' : 'Sign in'}</Link>
                {user && <button type="button" onClick={logout} className="rounded-md p-2 text-left text-sm font-medium hover:bg-canvas focus-ring">Sign out</button>}
              </nav>
            </details>
            {user && <button type="button" onClick={logout} className={`${linkStyle} hidden md:inline`}>Sign out</button>}
          </div>
        </div>
      </header>

      <main id="home-main" tabIndex={-1}>
        <div className="marketing-hero border-b border-line">
          <div className="mx-auto grid w-full max-w-7xl items-center gap-9 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[0.92fr_1.08fr] lg:gap-12 lg:py-24">
            <MotionEntrance className="min-w-0">
              <p className="marketing-accent mb-4 text-sm font-semibold">For coaching institutes in India</p>
              <h1 className="text-balance text-[clamp(2.65rem,5.1vw,4.7rem)] font-semibold leading-[1.02] tracking-[-0.06em] text-ink">Run your coaching institute <em className="marketing-editorial marketing-accent block">in one place.</em></h1>
              <p className="mt-5 max-w-lg text-pretty text-base leading-relaxed text-muted sm:text-lg">From admissions and attendance to assessments and fees, bring your team, students and parents into one connected workspace.</p>
              <div className="mt-7 flex flex-wrap items-center gap-2.5">
                <Link to={startPath} className={solid}>{startText}</Link>
                <a href="#workspace" className={outline}>Explore the workspace</a>
              </div>
            </MotionEntrance>
            <MotionEntrance className="min-w-0"><ProductPreview /></MotionEntrance>
          </div>
        </div>

        <section id="features" className={`${wrapper} scroll-mt-24 py-16 sm:py-24`}>
          <div className="max-w-2xl">
            <h2 className="text-balance text-3xl font-semibold tracking-tight text-ink sm:text-4xl">The work of running a coaching institute</h2>
            <p className="mt-3 text-base leading-relaxed text-muted">Keep academic and administrative work connected from the first enrollment to published results.</p>
          </div>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(([Icon, title, description], index) => (
              <article key={title} style={{ '--tile': `var(--m-${featureColors[index]})` }} className="marketing-feature rounded-2xl border border-line p-5 transition-shadow duration-200 hover:shadow-soft sm:p-6">
                <span className="mb-5 grid h-10 w-10 place-items-center rounded-xl bg-surface/80"><Icon size={19} aria-hidden="true" /></span>
                <h3 className="text-base font-semibold text-ink">{title}</h3>
                <p className="mt-2 text-base leading-relaxed text-muted">{description}</p>
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="roles-title" className="border-y border-line bg-surface">
          <div className={`${wrapper} grid gap-8 py-14 sm:py-20 lg:grid-cols-[0.8fr_1.2fr]`}>
            <div>
              <Users size={25} aria-hidden="true" />
              <h2 id="roles-title" className="mt-4 text-balance text-3xl font-semibold tracking-tight text-ink sm:text-4xl">A workspace for every role</h2>
              <p className="mt-3 text-base leading-relaxed text-muted">Role-based access keeps each view focused on the work and information available to that person.</p>
            </div>
            <dl className="grid gap-x-7 gap-y-6 sm:grid-cols-2">
              {ROLES.map(([role, description]) => <div key={role} className="border-t border-line pt-4"><dt className="font-semibold text-ink">{role}</dt><dd className="mt-2 text-base leading-relaxed text-muted">{description}</dd></div>)}
            </dl>
          </div>
        </section>

        <section aria-labelledby="setup-title" className={`${wrapper} py-14 sm:py-20`}>
          <h2 id="setup-title" className="text-3xl font-semibold tracking-tight text-ink sm:text-4xl">From setup to the first class</h2>
          <ol className="mt-7 grid gap-4 sm:grid-cols-3">
            {[[GraduationCap, 'blue', 'Register your institute', 'Create an owner account and set up your institute.'],
              [ListChecks, 'violet', 'Organize your classes', 'Add branches, courses, batches and the people who need access.'],
              [FileText, 'teal', 'Start tracking daily work', 'Publish a timetable, share material and record attendance as classes begin.']].map(([Icon, tone, title, copy]) => (
              <li key={title} className="rounded-xl border border-line bg-surface p-5">
                <span className={`ops-signal tone-${tone} grid h-10 w-10 place-items-center rounded-xl`}><Icon aria-hidden="true" size={20} /></span>
                <h3 className="mt-4 font-semibold text-ink">{title}</h3><p className="mt-2 text-base leading-relaxed text-muted">{copy}</p>
              </li>
            ))}
          </ol>
          <p className="mt-6 flex items-start gap-2 text-sm text-muted"><ShieldCheck aria-hidden="true" size={19} className="shrink-0" /> Institute records are scoped to the institute. Staff and guardian access is checked for the records they request.</p>
        </section>

        <section id="faq" aria-labelledby="faq-title" className="scroll-mt-24 border-y border-line bg-surface">
          <div className={`${wrapper} grid gap-7 py-14 sm:py-20 lg:grid-cols-[0.8fr_1.2fr]`}>
            <h2 id="faq-title" className="text-3xl font-semibold tracking-tight text-ink sm:text-4xl">Frequently asked questions</h2>
            <div className="divide-y divide-line border-y border-line">
              {FAQ.map(([question, answer]) => (
                <details key={question} className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-md py-4 text-base font-semibold text-ink focus-ring [&::-webkit-details-marker]:hidden">
                    {question}<ChevronDown size={17} aria-hidden="true" className="shrink-0 transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="pb-5 text-base leading-relaxed text-muted">{answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className={`${wrapper} py-14 sm:py-20`}>
          <div className="marketing-brand-block flex flex-col items-start justify-between gap-5 rounded-2xl p-6 sm:flex-row sm:items-center sm:p-9">
            <div className="flex items-start gap-3"><BadgeCheck size={22} aria-hidden="true" className="mt-1 shrink-0" /><h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Give your institute one place to work.</h2></div>
            <Link to={startPath} className={`${solid} shrink-0`}>{startText}</Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-surface">
        <div className={`${wrapper} flex flex-wrap items-center justify-between gap-4 py-6`}>
          <Mark />
          <span className="text-sm text-muted">Coaching management for India</span>
          <Link to="/support" className={linkStyle}>Support</Link>
          <Link to={user ? '/account/profile' : '/auth/login'} className={linkStyle}>{user ? 'Account' : 'Sign in'}</Link>
        </div>
      </footer>
    </div>
  );
}
