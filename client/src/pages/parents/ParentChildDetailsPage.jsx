// client/src/pages/parents/ParentChildDetailsPage.jsx
// /dashboard/children/:studentId — Scoped child overview for an authenticated PARENT user.

import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Card, PageTitle } from '../../components/ui';
import { Badge, EmptyState, Skeleton, StatusBadge } from '../../components/data-display';
import { Alert } from '../../components/feedback';
import { getMyChildDetails, describeError } from '../../services/parentPortalService';
import { formatDay } from '../../utils/studentPresentation';
import { formatAttendancePercentage } from '../../services/attendanceService';

const RELATIONSHIP_LABELS = {
  MOTHER: 'Mother',
  FATHER: 'Father',
  LEGAL_GUARDIAN: 'Legal Guardian',
  OTHER_GUARDIAN: 'Other Guardian',
};

export const ParentChildDetailsPage = () => {
  const { studentId } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState(null);

  const loadDetails = useCallback(async () => {
    try {
      setLoading(true);
      setErrorState(null);
      const res = await getMyChildDetails(studentId);
      setData(res);
    } catch (err) {
      setErrorState(describeError(err));
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    loadDetails();
  }, [loadDetails]);

  if (loading) {
    return (
      <DashboardLayout>
        <div className="mx-auto max-w-5xl space-y-4">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-44 w-full rounded-xl" />
          <Skeleton className="h-56 w-full rounded-xl" />
        </div>
      </DashboardLayout>
    );
  }

  if (errorState?.kind === 'notFound') {
    return (
      <DashboardLayout>
        <EmptyState
          headingLevel={1}
          title="Student record not found"
          description="This student is either not linked to your parent profile or is no longer active."
          action={<Link to="/dashboard" className="text-sm font-medium text-primary-700 hover:underline">Back to Child Progress</Link>}
        />
      </DashboardLayout>
    );
  }

  if (errorState?.kind === 'forbidden') {
    return (
      <DashboardLayout>
        <EmptyState
          headingLevel={1}
          title="Parent Portal access required"
          description={errorState.message}
          action={<Link to="/dashboard" className="text-sm font-medium text-primary-700 hover:underline">Back to dashboard</Link>}
        />
      </DashboardLayout>
    );
  }

  if (errorState || !data?.child) {
    return (
      <DashboardLayout>
        <Alert variant="error" title="Could not load child details">
          <p>{errorState?.message || 'Unable to load student overview.'}</p>
        </Alert>
      </DashboardLayout>
    );
  }

  const { child, batches = [], currentSession, attendanceSummary } = data;
  const relLabel = RELATIONSHIP_LABELS[child.relationship?.relationshipType] || child.relationship?.relationshipType || 'Guardian';

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-5xl space-y-6">
        <nav aria-label="Breadcrumb" className="text-sm text-slate-600">
          <Link to="/dashboard" className="hover:text-primary-700 hover:underline">Child Progress</Link>
          <span aria-hidden="true"> / </span>
          <span aria-current="page">{child.fullName}</span>
        </nav>

        <header className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <PageTitle title={child.fullName} subtitle={`Admission #${child.admissionNumber}`} />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <StatusBadge status={child.status} />
              <Badge variant="default">{relLabel}</Badge>
              {child.relationship?.isPrimary && <Badge variant="info">Primary Guardian</Badge>}
              {child.relationship?.isEmergencyContact && <Badge variant="warning">Emergency Contact</Badge>}
            </div>
          </div>
          {currentSession && (
            <div className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs text-slate-600">
              <span className="block font-semibold text-slate-800">{currentSession.name}</span>
              <span>{currentSession.sessionCode}</span>
            </div>
          )}
        </header>

        <Card>
          <Card.Header>
            <h2 className="text-base font-semibold text-slate-900">Academic &amp; Enrollment Profile</h2>
          </Card.Header>
          <Card.Body>
            <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-slate-500">Branch</dt>
                <dd className="font-medium text-slate-900">
                  {child.branch ? `${child.branch.name} (${child.branch.code})` : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Grade / Class</dt>
                <dd className="font-medium text-slate-900">{child.grade || '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">School</dt>
                <dd className="font-medium text-slate-900">{child.schoolName || '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Admission Date</dt>
                <dd className="font-medium text-slate-900">{formatDay(child.admissionDate) || '—'}</dd>
              </div>
            </dl>
          </Card.Body>
        </Card>

        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-slate-900">Enrolled Batches &amp; Faculty ({batches.length})</h2>
          {batches.length === 0 ? (
            <EmptyState
              headingLevel={3}
              title="No active batches yet"
              description="Your child is not currently enrolled in any active instructional batches."
            />
          ) : (
            <div className="space-y-4">
              {batches.map((batch) => (
                <Card key={batch.id}>
                  <Card.Header className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h3 className="text-base font-semibold text-slate-900">
                        {batch.name} <span className="font-mono text-xs font-normal text-slate-500">({batch.batchCode})</span>
                      </h3>
                      {batch.description && <p className="text-xs text-slate-600">{batch.description}</p>}
                    </div>
                    <span className="text-xs text-slate-500">
                      {batch.startDate ? `Starts ${formatDay(batch.startDate)}` : 'Ongoing'}
                      {batch.endDate ? ` · Ends ${formatDay(batch.endDate)}` : ''}
                    </span>
                  </Card.Header>
                  <Card.Body>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Assigned Tutors</p>
                    {batch.tutors?.length ? (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {batch.tutors.map((t) => (
                          <div key={t.id} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-sm">
                            <p className="font-semibold text-slate-900">{t.fullName}</p>
                            {t.qualificationSummary && <p className="text-xs text-slate-600">{t.qualificationSummary}</p>}
                            {t.specialization && <p className="text-xs text-slate-600">Specialization: {t.specialization}</p>}
                            {t.expertiseSubjects?.length > 0 && (
                              <div className="mt-1.5 flex flex-wrap gap-1">
                                {t.expertiseSubjects.map((subj) => (
                                  <Badge key={subj} variant="secondary">{subj}</Badge>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">No tutors currently listed for this batch.</p>
                    )}
                  </Card.Body>
                </Card>
              ))}
            </div>
          )}
        </section>

        <Card>
          <Card.Header className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Attendance Overview</h2>
            <Link to="/dashboard/attendance" className="text-xs font-semibold text-primary-700 hover:underline">
              View Monthly Calendar &amp; History →
            </Link>
          </Card.Header>
          <Card.Body className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
            <div>
              <p className="text-xs text-slate-500">Attendance Rate</p>
              <p className="text-lg font-bold text-primary-700">
                {formatAttendancePercentage(attendanceSummary?.attendancePercentage)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Present</p>
              <p className="text-lg font-semibold text-emerald-700">{attendanceSummary?.presentCount ?? 0}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Late</p>
              <p className="text-lg font-semibold text-amber-700">{attendanceSummary?.lateCount ?? 0}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Absent</p>
              <p className="text-lg font-semibold text-rose-700">{attendanceSummary?.absentCount ?? 0}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Leave</p>
              <p className="text-lg font-semibold text-sky-700">{attendanceSummary?.leaveCount ?? 0}</p>
            </div>
          </Card.Body>
        </Card>

        <Card>
          <Card.Header className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Academic Modules</h2>
            <Link to="/dashboard/results" className="text-xs font-semibold text-primary-700 hover:underline">
              View Published Results →
            </Link>
          </Card.Header>
          <Card.Body className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3 flex items-center justify-between">
              <span className="font-medium text-slate-800">Assessments &amp; Results</span>
              <Badge variant="success">Active</Badge>
            </div>
            {['Assignments & Homework', 'Fee Payments', 'Announcements'].map((label) => (
              <div key={label} className="rounded-lg border border-slate-200 p-3 flex items-center justify-between">
                <span className="font-medium text-slate-700">{label}</span>
                <Badge variant="secondary">Coming Soon</Badge>
              </div>
            ))}
          </Card.Body>
        </Card>
      </div>
    </DashboardLayout>
  );
};

export default ParentChildDetailsPage;
