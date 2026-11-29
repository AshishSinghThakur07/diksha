// client/src/pages/parents/ParentPortalDashboard.jsx
// Dedicated Module 15 Layer 1 Parent Portal dashboard rendered at /dashboard for signed-in PARENT accounts.
// Displays only live, verified Modules 09–14 data (Parent profile, linked children, branches, enrolled batches,
// current Academic Session) and marks unbuilt future modules explicitly as "Coming Soon" with zero placeholder figures.

import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, PageTitle } from '../../components/ui';
import { Input, Select } from '../../components/forms';
import { Badge, EmptyState, Skeleton, StatusBadge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/data-display';
import { Alert, Modal, useToast } from '../../components/feedback';
import {
  getMyPortalProfile,
  updateMyPortalProfile,
  getMyChildren,
  parentChildPath,
  describeError,
} from '../../services/parentPortalService';
import { formatDay } from '../../utils/studentPresentation';
import { formatAttendancePercentage } from '../../services/attendanceService';

const RELATIONSHIP_LABELS = {
  MOTHER: 'Mother',
  FATHER: 'Father',
  LEGAL_GUARDIAN: 'Legal Guardian',
  OTHER_GUARDIAN: 'Other Guardian',
};

const UPCOMING_MODULE_CARDS = [
  { key: 'fees', label: 'Fee Invoices & Payments', note: 'Installments, receipts, and fee history arrive with Fee Management.' },
];

export const ParentPortalDashboard = () => {
  const { addToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState(null);
  const [profile, setProfile] = useState(null);
  const [childrenData, setChildrenData] = useState({ currentSession: null, children: [] });
  const [selectedChildId, setSelectedChildId] = useState('');

  // Profile editor modal
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({ phone: '', alternatePhone: '', email: '', preferredLanguage: 'en' });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState(null);
  const [profileFieldErrors, setProfileFieldErrors] = useState({});

  const loadPortal = useCallback(async () => {
    try {
      setLoading(true);
      setErrorState(null);
      const [meData, childrenRes] = await Promise.all([
        getMyPortalProfile(),
        getMyChildren(),
      ]);
      setProfile(meData);
      setChildrenData({
        currentSession: childrenRes.currentSession || null,
        children: childrenRes.children || [],
      });
      const firstId = childrenRes.children?.[0]?.id || '';
      setSelectedChildId((prev) =>
        childrenRes.children?.some((c) => c.id === prev) ? prev : firstId
      );
    } catch (err) {
      setErrorState(describeError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPortal();
  }, [loadPortal]);

  const openProfileModal = () => {
    if (!profile?.parent) return;
    setProfileError(null);
    setProfileFieldErrors({});
    setEditForm({
      phone: profile.parent.phone || '',
      alternatePhone: profile.parent.alternatePhone || '',
      email: profile.parent.email || '',
      preferredLanguage: profile.parent.preferredLanguage || 'en',
    });
    setEditOpen(true);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!editForm.phone.trim() && !editForm.email.trim()) {
      setProfileError('Provide a phone number or an email address.');
      return;
    }
    try {
      setSavingProfile(true);
      setProfileError(null);
      setProfileFieldErrors({});
      const updated = await updateMyPortalProfile({
        phone: editForm.phone.trim(),
        alternatePhone: editForm.alternatePhone.trim(),
        email: editForm.email.trim(),
        preferredLanguage: editForm.preferredLanguage,
      });
      setProfile(updated);
      setEditOpen(false);
      addToast('Your contact details were updated.', 'success');
    } catch (err) {
      const parsed = describeError(err);
      setProfileError(parsed.message);
      setProfileFieldErrors(parsed.fieldErrors || {});
    } finally {
      setSavingProfile(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl space-y-6" aria-busy="true" aria-label="Loading parent portal">
        <Skeleton className="h-12 w-72" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Skeleton className="h-36 w-full rounded-xl" />
          <Skeleton className="h-36 w-full rounded-xl" />
        </div>
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  if (errorState?.kind === 'forbidden') {
    const isUnlinked = errorState.code === 'PARENT_NOT_LINKED';
    const isArchived = errorState.code === 'PARENT_ARCHIVED';
    return (
      <div className="mx-auto max-w-3xl py-8">
        <EmptyState
          headingLevel={1}
          title={
            isArchived
              ? 'Parent profile is archived'
              : isUnlinked
                ? 'Your portal account is awaiting profile linking'
                : 'Parent Portal unavailable'
          }
          description={
            isArchived
              ? 'This parent profile has been archived by your coaching institute. Contact the institute administrator for assistance.'
              : isUnlinked
                ? 'Your login account is active, but an institute administrator still needs to link it to your parent/guardian record.'
                : errorState.message
          }
        />
      </div>
    );
  }

  if (errorState || !profile) {
    return (
      <div className="mx-auto max-w-4xl">
        <Alert variant="error" title="Could not load Parent Portal">
          <p>{errorState?.message || 'Unable to reach server.'}</p>
          <Button size="sm" variant="secondary" className="mt-3" onClick={loadPortal}>
            Try again
          </Button>
        </Alert>
      </div>
    );
  }

  const children = childrenData.children || [];
  const selectedChild = children.find((c) => c.id === selectedChildId) || children[0] || null;
  const session = childrenData.currentSession;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Portal Header */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <PageTitle
            title={`Welcome, ${profile.parent.fullName}`}
            subtitle={profile.institute?.name ? `${profile.institute.name} · Family Portal` : 'Family Portal'}
          />
          <p className="mt-1 text-sm text-slate-600">
            Language: <span className="font-medium uppercase">{profile.parent.preferredLanguage}</span>
            {profile.parent.phone ? ` · ${profile.parent.phone}` : ''}
            {profile.parent.email ? ` · ${profile.parent.email}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/dashboard/assignments">
            <Button variant="secondary">Assignments</Button>
          </Link>
          <Link to="/dashboard/material">
            <Button variant="secondary">Study Materials</Button>
          </Link>
          <Link to="/dashboard/announcements">
            <Button variant="primary">Institute Announcements</Button>
          </Link>
          <Button variant="secondary" onClick={openProfileModal}>
            Edit Contact &amp; Language
          </Button>
        </div>
      </header>

      {/* Current Academic Session Strip */}
      {session && (
        <Card>
          <Card.Body className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Current Academic Session</p>
              <p className="text-base font-semibold text-slate-900">
                {session.name} <span className="font-mono text-sm font-normal text-slate-500">({session.sessionCode})</span>
              </p>
            </div>
            <div className="text-sm text-slate-600">
              {formatDay(session.startDate)} – {formatDay(session.endDate)}
            </div>
          </Card.Body>
        </Card>
      )}

      {/* Multi-Child Selector */}
      <section aria-label="Linked children" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">My Children ({children.length})</h2>
        </div>

        {children.length === 0 ? (
          <EmptyState
            headingLevel={3}
            title="No students linked yet"
            description="No active student guardian links are currently associated with your parent profile. Ask your institute administrator to link your children."
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {children.map((child) => {
              const isSelected = selectedChild?.id === child.id;
              const relLabel = RELATIONSHIP_LABELS[child.relationship.relationshipType] || child.relationship.relationshipType;
              return (
                <div
                  key={child.id}
                  className={`rounded-xl border p-4 transition-shadow ${
                    isSelected
                      ? 'border-primary-500 bg-primary-50/40 shadow-sm'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-slate-900">{child.fullName}</h3>
                      <p className="font-mono text-xs text-slate-500">{child.admissionNumber}</p>
                    </div>
                    <StatusBadge status={child.status} />
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                    <Badge variant="default">{relLabel}</Badge>
                    {child.relationship.isPrimary && <Badge variant="info">Primary</Badge>}
                    {child.branch && (
                      <Badge variant="secondary">
                        {child.branch.name} ({child.branch.code})
                      </Badge>
                    )}
                  </div>

                  <p className="mt-3 text-xs text-slate-600">
                    {child.grade ? `Grade: ${child.grade} · ` : ''}
                    {child.batches.length} active {child.batches.length === 1 ? 'batch' : 'batches'}
                  </p>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    <Button
                      size="sm"
                      variant={isSelected ? 'primary' : 'secondary'}
                      onClick={() => setSelectedChildId(child.id)}
                    >
                      {isSelected ? 'Viewing' : 'Select'}
                    </Button>
                    <Link
                      to={parentChildPath(child.id)}
                      className="text-xs font-semibold text-primary-700 hover:underline"
                    >
                      View Full Details →
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Active Selected Child Batch Snapshot */}
      {selectedChild && (
        <Card>
          <Card.Header className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {selectedChild.fullName} — Active Batches ({selectedChild.batches.length})
              </h2>
              <p className="text-xs text-slate-500">
                {selectedChild.branch ? `${selectedChild.branch.name} (${selectedChild.branch.code})` : ''}
                {selectedChild.schoolName ? ` · ${selectedChild.schoolName}` : ''}
              </p>
            </div>
            <Link to={parentChildPath(selectedChild.id)}>
              <Button variant="secondary" size="sm">Open Academic Overview</Button>
            </Link>
          </Card.Header>
          <Card.Body className="space-y-4">
            {selectedChild.attendanceSummary && (
              <div className="flex flex-col gap-2 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
                    Attendance Overview — {formatAttendancePercentage(selectedChild.attendanceSummary.attendancePercentage)}
                  </p>
                  <p className="text-xs text-slate-600">
                    Present {selectedChild.attendanceSummary.presentCount} · Late {selectedChild.attendanceSummary.lateCount} · Absent {selectedChild.attendanceSummary.absentCount} · Leave {selectedChild.attendanceSummary.leaveCount}
                    {selectedChild.attendanceSummary.lastMarkedDate ? ` · Last marked ${selectedChild.attendanceSummary.lastMarkedDate}` : ''}
                  </p>
                </div>
                <Link to="/dashboard/attendance" className="text-xs font-semibold text-primary-700 hover:underline shrink-0">
                  Open Attendance Calendar →
                </Link>
              </div>
            )}
            {selectedChild.batches.length === 0 ? (
              <p className="text-sm text-slate-500">This student is not currently enrolled in any active batches.</p>
            ) : (
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeader>Batch</TableHeader>
                    <TableHeader>Code</TableHeader>
                    <TableHeader>Dates</TableHeader>
                    <TableHeader>Assigned Tutors</TableHeader>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {selectedChild.batches.map((b) => (
                    <TableRow key={b.id}>
                      <TableCell className="font-medium text-slate-900">{b.name}</TableCell>
                      <TableCell className="font-mono text-xs">{b.batchCode}</TableCell>
                      <TableCell className="text-sm text-slate-600">
                        {b.startDate ? formatDay(b.startDate) : 'Ongoing'}
                        {b.endDate ? ` – ${formatDay(b.endDate)}` : ''}
                      </TableCell>
                      <TableCell className="text-sm text-slate-600">{b.tutorCount}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card.Body>
        </Card>
      )}

      {/* Honest Layer 2 Module Boundaries */}
      <section aria-label="Academic results & upcoming modules" className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Published Results &amp; Portal Modules</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <Card.Body className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">Published Test Results</h3>
                <Badge variant="success">Active</Badge>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                View finalized assessment &amp; quiz report cards, grades, and teacher feedback for linked children.
              </p>
              <Link to="/dashboard/results" className="inline-block text-xs font-semibold text-primary-700 hover:underline">
                View Official Results →
              </Link>
            </Card.Body>
          </Card>
          {UPCOMING_MODULE_CARDS.map((item) => (
            <Card key={item.key}>
              <Card.Body className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">{item.label}</h3>
                  <Badge variant="secondary">Coming Soon</Badge>
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">{item.note}</p>
              </Card.Body>
            </Card>
          ))}
        </div>
      </section>

      {/* Self-service Contact & Language Modal */}
      <Modal
        isOpen={editOpen}
        onClose={() => !savingProfile && setEditOpen(false)}
        title="Update Contact & Language Preferences"
        size="md"
      >
        <form onSubmit={handleSaveProfile} className="space-y-4">
          {profileError && <Alert variant="error">{profileError}</Alert>}
          <Input
            label="Phone Number"
            value={editForm.phone}
            onChange={(e) => setEditForm((prev) => ({ ...prev, phone: e.target.value }))}
            error={profileFieldErrors.phone}
            placeholder="10-digit mobile number"
          />
          <Input
            label="Alternate Phone"
            value={editForm.alternatePhone}
            onChange={(e) => setEditForm((prev) => ({ ...prev, alternatePhone: e.target.value }))}
            error={profileFieldErrors.alternatePhone}
            placeholder="Optional secondary number"
          />
          <Input
            label="Contact Email"
            type="email"
            value={editForm.email}
            onChange={(e) => setEditForm((prev) => ({ ...prev, email: e.target.value }))}
            error={profileFieldErrors.email}
          />
          <Select
            label="Preferred Language"
            value={editForm.preferredLanguage}
            onChange={(e) => setEditForm((prev) => ({ ...prev, preferredLanguage: e.target.value }))}
            error={profileFieldErrors.preferredLanguage}
            options={[
              { value: 'en', label: 'English' },
              { value: 'hi', label: 'Hindi' },
            ]}
          />
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <Button type="button" variant="secondary" onClick={() => setEditOpen(false)} disabled={savingProfile}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={savingProfile}>
              {savingProfile ? 'Saving...' : 'Save Preferences'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default ParentPortalDashboard;
