// client/src/pages/fees/FeesPage.jsx
// /dashboard/fees — Institute Fee Management Dashboard (Admin) & Role Entry View (Module 36).

import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Coins, FileSpreadsheet, Layers, Wallet } from 'lucide-react';
import { DashboardLayout } from '../../layouts';
import { Button, Card, PageTitle } from '../../components/ui';
import { Skeleton, StatCard } from '../../components/data-display';
import { Alert } from '../../components/feedback';
import { useAuth } from '../../context/AuthContext';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { getAssessmentMeta } from '../../services/assessmentService';
import { listBranches } from '../../services/branchService';
import { listStudents } from '../../services/studentService';
import {
  describeError,
  listAdjustments,
  listFeeStructures,
  listOverdueInstallments,
  listStudentFees,
  listUpcomingInstallments,
} from '../../services/feeService';
import { FeeStructurePanel } from '../../components/fees/FeeStructurePanel';
import { FeeAssignmentsPanel } from '../../components/fees/FeeAssignmentsPanel';
import { ConcessionsAndInstallmentsPanel } from '../../components/fees/ConcessionsAndInstallmentsPanel';
import { formatCurrencyMinor } from '../../utils/feePresentation';

const ADMIN_FEE_ROLES = new Set(['owner', 'admin', 'institute_admin', 'branch_admin']);
const OWNER_ROLES = new Set(['owner', 'institute_admin']);

const ADMIN_TABS = [
  { id: 'structures', label: 'Fee Structures' },
  { id: 'assignments', label: 'Assignments & Dues' },
  { id: 'installments', label: 'Installments & Concessions' },
];

export const FeesPage = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const isFeeAdmin = ADMIN_FEE_ROLES.has(user?.role);
  const isOwner = OWNER_ROLES.has(user?.role);
  const isStudentOrParent = user?.role === 'student' || user?.role === 'parent';

  const [activeTab, setActiveTab] = useState('structures');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [statusFilter, setStatusFilter] = useState('');

  const metaQuery = useQuery({
    queryKey: ['fees-meta'],
    queryFn: getAssessmentMeta,
    enabled: Boolean(user && isFeeAdmin),
  });

  const branchesQuery = useQuery({
    queryKey: ['fees-branches'],
    queryFn: () => listBranches({ status: 'active', limit: 100 }),
    enabled: Boolean(user && isFeeAdmin),
  });

  const studentsQuery = useQuery({
    queryKey: ['fees-students'],
    queryFn: () => listStudents({ status: 'active', limit: 100 }),
    enabled: Boolean(user && isFeeAdmin),
  });

  const structuresQuery = useQuery({
    queryKey: ['fees-structures'],
    queryFn: () => listFeeStructures({ limit: 100 }),
    enabled: Boolean(user && isFeeAdmin),
  });

  const studentFeesQuery = useQuery({
    queryKey: ['fees-student-fees', debouncedSearch, statusFilter],
    queryFn: () => listStudentFees({ search: debouncedSearch, status: statusFilter, limit: 100 }),
    enabled: Boolean(user && isFeeAdmin),
  });

  const overdueQuery = useQuery({
    queryKey: ['fees-overdue-installments'],
    queryFn: () => listOverdueInstallments({ limit: 100 }),
    enabled: Boolean(user && isFeeAdmin),
  });

  const upcomingQuery = useQuery({
    queryKey: ['fees-upcoming-installments'],
    queryFn: () => listUpcomingInstallments({ days: 30, limit: 100 }),
    enabled: Boolean(user && isFeeAdmin),
  });

  const adjustmentsQuery = useQuery({
    queryKey: ['fees-adjustments'],
    queryFn: () => listAdjustments({ limit: 100 }),
    enabled: Boolean(user && isFeeAdmin),
  });

  const structures = useMemo(() => structuresQuery.data?.items || [], [structuresQuery.data?.items]);
  const studentFees = useMemo(() => studentFeesQuery.data?.items || [], [studentFeesQuery.data?.items]);
  const overdueInstallments = useMemo(() => overdueQuery.data?.items || [], [overdueQuery.data?.items]);
  const upcomingInstallments = useMemo(() => upcomingQuery.data?.items || [], [upcomingQuery.data?.items]);
  const adjustments = useMemo(() => adjustmentsQuery.data?.items || [], [adjustmentsQuery.data?.items]);
  const sessions = useMemo(() => metaQuery.data?.sessions || metaQuery.data?.academicSessions || [], [metaQuery.data]);
  const batches = useMemo(() => metaQuery.data?.batches || [], [metaQuery.data]);
  const branches = useMemo(() => branchesQuery.data?.branches || [], [branchesQuery.data?.branches]);
  const students = useMemo(() => studentsQuery.data?.students || [], [studentsQuery.data?.students]);

  const adminKpis = useMemo(() => {
    let totalPayable = 0;
    let totalOutstanding = 0;
    let totalConcession = 0;
    for (const fee of studentFees) {
      if (fee.status === 'cancelled') continue;
      totalPayable += fee.payableAmountMinor || 0;
      totalOutstanding += fee.outstandingAmountMinor || 0;
      totalConcession += fee.concessionAmountMinor || 0;
    }
    const pendingConcessions = adjustments.filter((a) => a.approvalStatus === 'pending').length;
    return {
      activeStructures: structures.filter((s) => s.status === 'active').length,
      totalPayable,
      totalOutstanding,
      totalConcession,
      overdueCount: overdueInstallments.length,
      pendingConcessions,
    };
  }, [structures, studentFees, overdueInstallments, adjustments]);

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ['fees-structures'] });
    queryClient.invalidateQueries({ queryKey: ['fees-student-fees'] });
    queryClient.invalidateQueries({ queryKey: ['fees-overdue-installments'] });
    queryClient.invalidateQueries({ queryKey: ['fees-upcoming-installments'] });
    queryClient.invalidateQueries({ queryKey: ['fees-adjustments'] });
  };

  if (!isFeeAdmin && !isStudentOrParent) {
    return (
      <DashboardLayout>
        <div className="space-y-6">
          <PageTitle
            title="Fees & Finance"
            subtitle="Student fee ledgers are restricted to authorized institute finance administrators, students, and guardians."
          />
          <Alert variant="warning" title="Finance Access Restricted">
            <p>Your account role does not hold institute fee permissions.</p>
          </Alert>
        </div>
      </DashboardLayout>
    );
  }

  if (isStudentOrParent) {
    return (
      <DashboardLayout>
        <div className="space-y-6">
          <PageTitle
            title={user?.role === 'parent' ? 'Child Fee Obligations' : 'My Fee Status'}
            subtitle="Inspect assigned fee obligations, concessions, upcoming dues, and installment schedules."
            onRefresh={refreshAll}
          />
          <Card>
            <Card.Header>
              <h2 className="text-base font-semibold text-slate-900">Fee Portal Summary</h2>
            </Card.Header>
            <Card.Body>
              <p className="text-sm text-slate-600">Personal &amp; child fee ledger details are loading in the next sprint.</p>
            </Card.Body>
          </Card>
        </div>
      </DashboardLayout>
    );
  }

  const firstError = structuresQuery.error || studentFeesQuery.error;

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageTitle
          title="Fees & Finance Management"
          subtitle="Configure institute fee structures, assign cohort obligations, manage installment dues, and govern concessions & late-fee policies."
          onRefresh={refreshAll}
          refreshing={structuresQuery.isFetching || studentFeesQuery.isFetching}
        />

        {firstError && (
          <Alert variant="error" title="Could not load fee management data">
            <p>{describeError(firstError).message}</p>
          </Alert>
        )}

        <section aria-label="Institute Fee Overview">
          <h2 className="mb-3 text-base font-semibold text-slate-900">Institute Fee Overview</h2>
          {structuresQuery.isLoading ? (
            <Skeleton className="h-24 w-full rounded-xl" />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6">
              <StatCard label="Active Structures" value={adminKpis.activeStructures} icon={Layers} />
              <StatCard label="Net Payable Assigned" value={formatCurrencyMinor(adminKpis.totalPayable)} icon={Coins} />
              <StatCard label="Outstanding Dues" value={formatCurrencyMinor(adminKpis.totalOutstanding)} icon={Wallet} />
              <StatCard label="Approved Concessions" value={formatCurrencyMinor(adminKpis.totalConcession)} icon={CheckCircle2} />
              <StatCard label="Overdue Installments" value={adminKpis.overdueCount} icon={AlertTriangle} />
              <StatCard label="Pending Approvals" value={adminKpis.pendingConcessions} icon={FileSpreadsheet} />
            </div>
          )}
        </section>

        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          {ADMIN_TABS.map((tab) => (
            <Button
              key={tab.id}
              size="sm"
              variant={activeTab === tab.id ? 'primary' : 'secondary'}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </Button>
          ))}
        </div>

        {activeTab === 'structures' && (
          <FeeStructurePanel
            structures={structures}
            sessions={sessions}
            branches={branches}
            isOwner={isOwner}
            onChanged={refreshAll}
          />
        )}

        {activeTab === 'assignments' && (
          <FeeAssignmentsPanel
            structures={structures}
            batches={batches}
            students={students}
            studentFees={studentFees}
            search={search}
            onSearchChange={setSearch}
            statusFilter={statusFilter}
            onStatusFilterChange={setStatusFilter}
            onChanged={refreshAll}
          />
        )}

        {activeTab === 'installments' && (
          <ConcessionsAndInstallmentsPanel
            overdueInstallments={overdueInstallments}
            upcomingInstallments={upcomingInstallments}
            adjustments={adjustments}
            canApproveConcessions={isOwner}
            onChanged={refreshAll}
          />
        )}
      </div>
    </DashboardLayout>
  );
};

export default FeesPage;
