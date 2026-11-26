// client/src/pages/parents/ParentDetailsPage.jsx
import React, { useCallback, useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Button, PageTitle } from '../../components/ui';
import { Checkbox, Input, PasswordInput, Select } from '../../components/forms';
import { Badge, EmptyState, Skeleton, Table, TableHead, TableHeader, TableRow, TableBody, TableCell } from '../../components/data-display';
import { Alert, ConfirmationDialog, Modal, useToast } from '../../components/feedback';
import { ParentStatusBadge } from '../../components/parents/ParentStatusBadge';
import {
  getParent,
  getParentStudents,
  archiveParent,
  linkParentAccount,
  unlinkParentAccount,
  linkGuardian,
  updateGuardianRelationship,
  unlinkGuardian,
  describeError,
} from '../../services/parentService';
import { listStudents } from '../../services/studentService';
import { listUsers } from '../../services/userService';

const RELATIONSHIP_LABELS = {
  MOTHER: 'Mother',
  FATHER: 'Father',
  LEGAL_GUARDIAN: 'Legal Guardian',
  OTHER_GUARDIAN: 'Other Guardian',
};

const RELATIONSHIP_OPTIONS = Object.entries(RELATIONSHIP_LABELS).map(([value, label]) => ({ value, label }));

export const ParentDetailsPage = () => {
  const { parentId } = useParams();
  const { addToast } = useToast();

  const [parent, setParent] = useState(null);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState(null);

  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiving, setArchiving] = useState(false);

  // Account Link modal state
  const [linkAccountOpen, setLinkAccountOpen] = useState(false);
  const [accountMode, setAccountMode] = useState('provision'); // 'provision' | 'existing'
  const [existingParentUsers, setExistingParentUsers] = useState([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [provisionForm, setProvisionForm] = useState({
    fullName: '',
    email: '',
    password: '',
    phone: '',
    preferredLanguage: 'en',
  });
  const [accountError, setAccountError] = useState(null);
  const [accountFieldErrors, setAccountFieldErrors] = useState({});
  const [linkingAccount, setLinkingAccount] = useState(false);
  const [unlinkAccountOpen, setUnlinkAccountOpen] = useState(false);
  const [unlinkingAccount, setUnlinkingAccount] = useState(false);

  // Link Student (Guardian) modal state
  const [linkStudentOpen, setLinkStudentOpen] = useState(false);
  const [studentSearch, setStudentSearch] = useState('');
  const [candidateStudents, setCandidateStudents] = useState([]);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [relationshipType, setRelationshipType] = useState('MOTHER');
  const [isPrimary, setIsPrimary] = useState(false);
  const [isEmergencyContact, setIsEmergencyContact] = useState(false);
  const [studentLinkError, setStudentLinkError] = useState(null);
  const [linkingStudent, setLinkingStudent] = useState(false);

  // Edit / Unlink Guardian relationship state
  const [editingRel, setEditingRel] = useState(null);
  const [unlinkRelConfirm, setUnlinkRelConfirm] = useState(null);
  const [savingRel, setSavingRel] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setErrorState(null);
      const [parentData, studentsData] = await Promise.all([
        getParent(parentId),
        getParentStudents(parentId).catch(() => []),
      ]);
      setParent(parentData);
      setStudents(studentsData || []);
    } catch (err) {
      setErrorState(describeError(err));
    } finally {
      setLoading(false);
    }
  }, [parentId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleConfirmArchive = async () => {
    try {
      setArchiving(true);
      const updated = await archiveParent(parentId, 'Archived from management UI');
      setParent(updated);
      setArchiveOpen(false);
      addToast('Parent record archived.', 'success');
    } catch (err) {
      addToast(describeError(err).message, 'error');
    } finally {
      setArchiving(false);
    }
  };

  // ─── Account linking ───────────────────────────────────────────────────────
  const openAccountLinkModal = async () => {
    setAccountError(null);
    setAccountFieldErrors({});
    setAccountMode('provision');
    setSelectedUserId('');
    setProvisionForm({
      fullName: parent?.fullName || '',
      email: parent?.email || '',
      password: '',
      phone: '',
      preferredLanguage: parent?.preferredLanguage || 'en',
    });
    setLinkAccountOpen(true);

    try {
      const data = await listUsers({ role: 'parent', status: 'active', limit: 100 });
      setExistingParentUsers(data.users || []);
    } catch {
      setExistingParentUsers([]);
    }
  };

  const handleLinkAccountSubmit = async (e) => {
    e.preventDefault();
    try {
      setLinkingAccount(true);
      setAccountError(null);
      setAccountFieldErrors({});
      const payload =
        accountMode === 'existing'
          ? { userId: selectedUserId }
          : {
              email: provisionForm.email.trim(),
              password: provisionForm.password,
              ...(provisionForm.fullName.trim() ? { fullName: provisionForm.fullName.trim() } : {}),
              ...(provisionForm.phone.trim() ? { phone: provisionForm.phone.trim() } : {}),
              preferredLanguage: provisionForm.preferredLanguage,
            };

      const updated = await linkParentAccount(parentId, payload);
      setParent(updated);
      setLinkAccountOpen(false);
      addToast('Parent portal login linked.', 'success');
    } catch (err) {
      const parsed = describeError(err);
      setAccountError(parsed.message);
      setAccountFieldErrors(parsed.fieldErrors || {});
    } finally {
      setLinkingAccount(false);
    }
  };

  const handleConfirmUnlinkAccount = async () => {
    try {
      setUnlinkingAccount(true);
      const updated = await unlinkParentAccount(parentId, 'Unlinked from parent profile');
      setParent(updated);
      setUnlinkAccountOpen(false);
      addToast('Login account unlinked from parent profile.', 'success');
    } catch (err) {
      addToast(describeError(err).message, 'error');
    } finally {
      setUnlinkingAccount(false);
    }
  };

  // ─── Student-Guardian linking ──────────────────────────────────────────────
  const loadCandidateStudents = useCallback(async (queryText) => {
    try {
      const data = await listStudents({ search: queryText || undefined, status: 'active', limit: 25 });
      setCandidateStudents(data.students || []);
    } catch {
      setCandidateStudents([]);
    }
  }, []);

  const openLinkStudentModal = () => {
    setStudentLinkError(null);
    setSelectedStudentId('');
    setStudentSearch('');
    setRelationshipType('MOTHER');
    setIsPrimary(false);
    setIsEmergencyContact(false);
    setLinkStudentOpen(true);
    loadCandidateStudents('');
  };

  const handleLinkStudentSubmit = async (e) => {
    e.preventDefault();
    if (!selectedStudentId) {
      setStudentLinkError('Please select a student.');
      return;
    }
    try {
      setLinkingStudent(true);
      setStudentLinkError(null);
      await linkGuardian(selectedStudentId, {
        parentId,
        relationshipType,
        isPrimary,
        isEmergencyContact,
      });
      setLinkStudentOpen(false);
      addToast('Student linked to guardian.', 'success');
      await loadData();
    } catch (err) {
      setStudentLinkError(describeError(err).message);
    } finally {
      setLinkingStudent(false);
    }
  };

  const handleEditRelationshipSubmit = async (e) => {
    e.preventDefault();
    if (!editingRel) return;
    try {
      setSavingRel(true);
      await updateGuardianRelationship(editingRel.studentId, editingRel.relationshipId, {
        relationshipType: editingRel.relationshipType,
        isPrimary: editingRel.isPrimary,
        isEmergencyContact: editingRel.isEmergencyContact,
      });
      setEditingRel(null);
      addToast('Guardian relationship updated.', 'success');
      await loadData();
    } catch (err) {
      addToast(describeError(err).message, 'error');
    } finally {
      setSavingRel(false);
    }
  };

  const handleConfirmUnlinkStudent = async () => {
    if (!unlinkRelConfirm) return;
    try {
      setSavingRel(true);
      await unlinkGuardian(unlinkRelConfirm.studentId, unlinkRelConfirm.relationshipId, 'Unlinked from parent profile');
      setUnlinkRelConfirm(null);
      addToast('Student unlinked from parent.', 'success');
      await loadData();
    } catch (err) {
      addToast(describeError(err).message, 'error');
    } finally {
      setSavingRel(false);
    }
  };

  if (loading) {
    return (
      <DashboardLayout>
        <div className="space-y-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-64 w-full" />
        </div>
      </DashboardLayout>
    );
  }

  if (errorState?.kind === 'notFound') {
    return (
      <DashboardLayout>
        <EmptyState
          headingLevel={2}
          title="Parent not found"
          description="It may not exist, or you may not have access to it."
          action={<Link to="/dashboard/parents" className="text-sm font-medium text-primary-700 hover:underline">Back to parents</Link>}
        />
      </DashboardLayout>
    );
  }

  if (errorState || !parent) {
    return (
      <DashboardLayout>
        <Alert variant="error" title="Could not load parent">
          <p>{errorState?.message || 'Something went wrong.'}</p>
        </Alert>
      </DashboardLayout>
    );
  }

  const canManageRelationships = Boolean(parent.permissions?.manageRelationships) && !parent.archived;
  const canManageAccountLink = Boolean(parent.permissions?.manageAccountLink) && !parent.archived;

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <nav aria-label="Breadcrumb" className="text-sm text-slate-600">
          <Link to="/dashboard/parents" className="hover:text-primary-700 hover:underline">Parents</Link>
          <span aria-hidden="true"> / </span>
          <span aria-current="page">{parent.fullName}</span>
        </nav>

        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <PageTitle
            title={parent.fullName}
            subtitle={`Parent ID: ${parent.id}`}
          />
          <div className="flex flex-wrap gap-2">
            {parent.permissions?.update && !parent.archived && (
              <Link to={`/dashboard/parents/${parentId}/edit`}>
                <Button variant="secondary">Edit</Button>
              </Link>
            )}
            {parent.permissions?.archive && !parent.archived && (
              <Button variant="danger" onClick={() => setArchiveOpen(true)}>
                Archive
              </Button>
            )}
          </div>
        </div>

        {parent.archived && (
          <Alert variant="warning">
            This parent record is archived. Portal access and guardian editing are disabled.
          </Alert>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white p-6 rounded-lg border border-slate-200 shadow-sm space-y-4">
            <h3 className="font-semibold text-slate-800 text-lg border-b pb-2">Contact Details</h3>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <span className="text-slate-500 block">Phone</span>
                <span className="font-medium text-slate-900">{parent.phone || '—'}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Alternate Phone</span>
                <span className="font-medium text-slate-900">{parent.alternatePhone || '—'}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Email</span>
                <span className="font-medium text-slate-900">{parent.email || '—'}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Preferred Language</span>
                <span className="font-medium text-slate-900 uppercase">{parent.preferredLanguage || 'EN'}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Record Status</span>
                <ParentStatusBadge status={parent.status} />
              </div>
            </div>
          </div>

          <div className="bg-white p-6 rounded-lg border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="font-semibold text-slate-800 text-lg">Portal Account Binding</h3>
              <Badge variant={parent.linked ? 'success' : 'secondary'}>
                {parent.linked ? 'Linked' : 'Not Linked'}
              </Badge>
            </div>

            {parent.linked && parent.linkedUser ? (
              <div className="space-y-3 text-sm">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <span className="text-slate-500 block">Linked User Name</span>
                    <span className="font-medium text-slate-900">{parent.linkedUser.fullName}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Account Status</span>
                    <Badge variant={parent.linkedUser.status === 'active' ? 'success' : 'warning'}>
                      {parent.linkedUser.status}
                    </Badge>
                  </div>
                  {parent.linkedUser.email && (
                    <div className="col-span-2">
                      <span className="text-slate-500 block">Login Email</span>
                      <span className="font-medium text-slate-900">{parent.linkedUser.email}</span>
                    </div>
                  )}
                </div>
                {canManageAccountLink && (
                  <div className="pt-2">
                    <Button variant="secondary" size="sm" onClick={() => setUnlinkAccountOpen(true)}>
                      Unlink Login Account
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3 text-sm text-slate-600">
                <p>No user login account is linked to this parent record yet.</p>
                {canManageAccountLink ? (
                  <Button variant="primary" size="sm" onClick={openAccountLinkModal}>
                    Link or Provision Login Account
                  </Button>
                ) : (
                  <p className="text-xs text-slate-400">
                    Institute administrators can bind an active parent login account here.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="bg-white p-6 rounded-lg border border-slate-200 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b pb-3">
            <h3 className="font-semibold text-slate-800 text-lg">Linked Students ({students.length})</h3>
            {canManageRelationships && (
              <Button variant="primary" size="sm" onClick={openLinkStudentModal}>
                Link Student
              </Button>
            )}
          </div>

          {students.length === 0 ? (
            <p className="text-sm text-slate-500">No students currently linked to this guardian.</p>
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeader>Student</TableHeader>
                  <TableHeader>Admission #</TableHeader>
                  <TableHeader>Branch</TableHeader>
                  <TableHeader>Relationship</TableHeader>
                  {canManageRelationships && <TableHeader className="text-right">Actions</TableHeader>}
                </TableRow>
              </TableHead>
              <TableBody>
                {students.map((item) => {
                  const s = item.student;
                  const rel = item.relationship;
                  const relLabel = RELATIONSHIP_LABELS[rel.relationshipType] || rel.relationshipType;
                  return (
                    <TableRow key={rel.id}>
                      <TableCell className="font-medium text-primary-600">
                        <Link to={`/dashboard/students/${s.id}`} className="hover:underline">
                          {s.fullName}
                        </Link>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{s.admissionNumber || '—'}</TableCell>
                      <TableCell>{s.branch ? `${s.branch.name} (${s.branch.code})` : '—'}</TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{relLabel}</span>
                          {rel.isPrimary && <Badge variant="info">Primary</Badge>}
                          {rel.isEmergencyContact && <Badge variant="warning">Emergency</Badge>}
                        </div>
                      </TableCell>
                      {canManageRelationships && (
                        <TableCell className="text-right space-x-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              setEditingRel({
                                studentId: s.id,
                                studentName: s.fullName,
                                relationshipId: rel.id,
                                relationshipType: rel.relationshipType,
                                isPrimary: !!rel.isPrimary,
                                isEmergencyContact: !!rel.isEmergencyContact,
                              })
                            }
                          >
                            Edit
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setUnlinkRelConfirm({
                                studentId: s.id,
                                studentName: s.fullName,
                                relationshipId: rel.id,
                              })
                            }
                          >
                            Unlink
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </div>
      </div>

      {/* Archive confirmation */}
      <ConfirmationDialog
        isOpen={archiveOpen}
        onClose={() => !archiving && setArchiveOpen(false)}
        onConfirm={handleConfirmArchive}
        title="Archive Parent Record"
        message={`Archive ${parent.fullName}? Archived parent records become read-only and lose Parent Portal eligibility.`}
        confirmText="Archive"
        isDangerous
        isLoading={archiving}
      />

      {/* Account Link modal */}
      <Modal
        isOpen={linkAccountOpen}
        onClose={() => !linkingAccount && setLinkAccountOpen(false)}
        title="Link Parent Portal Login Account"
        size="md"
      >
        <form onSubmit={handleLinkAccountSubmit} className="space-y-4">
          {accountError && <Alert variant="error">{accountError}</Alert>}

          <div className="flex gap-2 border-b border-slate-200 pb-3">
            <Button
              type="button"
              size="sm"
              variant={accountMode === 'provision' ? 'primary' : 'secondary'}
              onClick={() => setAccountMode('provision')}
            >
              Create New Parent Login
            </Button>
            <Button
              type="button"
              size="sm"
              variant={accountMode === 'existing' ? 'primary' : 'secondary'}
              onClick={() => setAccountMode('existing')}
            >
              Link Existing Parent User
            </Button>
          </div>

          {accountMode === 'provision' ? (
            <div className="space-y-4">
              <Input
                label="Account Full Name"
                value={provisionForm.fullName}
                onChange={(e) => setProvisionForm((p) => ({ ...p, fullName: e.target.value }))}
                error={accountFieldErrors.fullName}
              />
              <Input
                label="Login Email"
                type="email"
                value={provisionForm.email}
                onChange={(e) => setProvisionForm((p) => ({ ...p, email: e.target.value }))}
                error={accountFieldErrors.email}
                required
              />
              <PasswordInput
                label="Initial Password"
                value={provisionForm.password}
                onChange={(e) => setProvisionForm((p) => ({ ...p, password: e.target.value }))}
                error={accountFieldErrors.password}
                placeholder="At least 8 characters"
                required
              />
              <Input
                label="Account Phone (Optional)"
                value={provisionForm.phone}
                onChange={(e) => setProvisionForm((p) => ({ ...p, phone: e.target.value }))}
                error={accountFieldErrors.phone}
                placeholder="10-digit mobile number"
              />
            </div>
          ) : (
            <div className="space-y-3">
              <Select
                label="Active Parent Role Users in Institute"
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                error={accountFieldErrors.userId}
                options={[
                  { value: '', label: 'Select a parent user account...' },
                  ...existingParentUsers.map((u) => ({
                    value: u.id,
                    label: `${u.fullName} (${u.email || u.phone || u.id})`,
                  })),
                ]}
                required
              />
              {existingParentUsers.length === 0 && (
                <p className="text-xs text-slate-500">
                  No active parent-role user accounts found. Switch to &ldquo;Create New Parent Login&rdquo; above.
                </p>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button type="button" variant="secondary" onClick={() => setLinkAccountOpen(false)} disabled={linkingAccount}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={linkingAccount}>
              {linkingAccount ? 'Linking...' : 'Link Account'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Unlink account confirmation */}
      <ConfirmationDialog
        isOpen={unlinkAccountOpen}
        onClose={() => !unlinkingAccount && setUnlinkAccountOpen(false)}
        onConfirm={handleConfirmUnlinkAccount}
        title="Unlink Parent Login Account"
        message="Unlink the login account from this parent record? The user will no longer resolve this parent profile."
        confirmText="Unlink"
        isDangerous
        isLoading={unlinkingAccount}
      />

      {/* Link student guardian modal */}
      <Modal
        isOpen={linkStudentOpen}
        onClose={() => !linkingStudent && setLinkStudentOpen(false)}
        title="Link Student to Guardian"
        size="md"
      >
        <form onSubmit={handleLinkStudentSubmit} className="space-y-4">
          {studentLinkError && <Alert variant="error">{studentLinkError}</Alert>}

          <div className="flex gap-2 items-end">
            <div className="flex-1">
              <Input
                label="Find Active Student"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Search by name or admission #..."
              />
            </div>
            <Button type="button" variant="secondary" onClick={() => loadCandidateStudents(studentSearch)}>
              Search
            </Button>
          </div>

          <Select
            label="Student"
            value={selectedStudentId}
            onChange={(e) => setSelectedStudentId(e.target.value)}
            options={[
              { value: '', label: 'Choose a student...' },
              ...candidateStudents.map((s) => ({
                value: s.id,
                label: `${s.fullName} (${s.admissionNumber})`,
              })),
            ]}
            required
          />

          <Select
            label="Relationship Type"
            value={relationshipType}
            onChange={(e) => setRelationshipType(e.target.value)}
            options={RELATIONSHIP_OPTIONS}
          />

          <div className="space-y-2 pt-1">
            <Checkbox
              label="Primary Guardian"
              checked={isPrimary}
              onChange={(e) => setIsPrimary(e.target.checked)}
            />
            <Checkbox
              label="Emergency Contact"
              checked={isEmergencyContact}
              onChange={(e) => setIsEmergencyContact(e.target.checked)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button type="button" variant="secondary" onClick={() => setLinkStudentOpen(false)} disabled={linkingStudent}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={linkingStudent}>
              {linkingStudent ? 'Linking...' : 'Link Student'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit guardian relationship modal */}
      <Modal
        isOpen={!!editingRel}
        onClose={() => !savingRel && setEditingRel(null)}
        title={editingRel ? `Edit Guardian Link — ${editingRel.studentName}` : 'Edit Guardian Link'}
        size="sm"
      >
        {editingRel && (
          <form onSubmit={handleEditRelationshipSubmit} className="space-y-4">
            <Select
              label="Relationship Type"
              value={editingRel.relationshipType}
              onChange={(e) => setEditingRel((prev) => ({ ...prev, relationshipType: e.target.value }))}
              options={RELATIONSHIP_OPTIONS}
            />
            <Checkbox
              label="Primary Guardian"
              checked={editingRel.isPrimary}
              onChange={(e) => setEditingRel((prev) => ({ ...prev, isPrimary: e.target.checked }))}
            />
            <Checkbox
              label="Emergency Contact"
              checked={editingRel.isEmergencyContact}
              onChange={(e) => setEditingRel((prev) => ({ ...prev, isEmergencyContact: e.target.checked }))}
            />
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <Button type="button" variant="secondary" onClick={() => setEditingRel(null)} disabled={savingRel}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={savingRel}>
                {savingRel ? 'Saving...' : 'Save'}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Unlink guardian confirmation */}
      <ConfirmationDialog
        isOpen={!!unlinkRelConfirm}
        onClose={() => !savingRel && setUnlinkRelConfirm(null)}
        onConfirm={handleConfirmUnlinkStudent}
        title="Unlink Student"
        message={
          unlinkRelConfirm
            ? `Unlink ${unlinkRelConfirm.studentName} from ${parent.fullName}? Relationship history is preserved.`
            : ''
        }
        confirmText="Unlink"
        isDangerous
        isLoading={savingRel}
      />
    </DashboardLayout>
  );
};

export default ParentDetailsPage;
