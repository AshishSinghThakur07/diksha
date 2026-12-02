// client/src/pages/users/UserListPage.jsx
// /dashboard/users — Institute User Management (available to institute administrators)

import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { useAuth } from '../../context/AuthContext';
import { Button, PageTitle } from '../../components/ui';
import { Input, PasswordInput, SearchInput, Select } from '../../components/forms';
import { Table, TableHead, TableHeader, TableRow, TableBody, TableCell, Badge, EmptyState, Skeleton } from '../../components/data-display';
import { Alert, ConfirmationDialog, Modal, useToast } from '../../components/feedback';
import { listUsers, createUser, updateUser, changeUserStatus, linkStudentAccount, unlinkStudentAccount, describeError } from '../../services/userService';
import { listStudents } from '../../services/studentService';

const ROLE_OPTIONS = [
  { value: 'parent', label: 'Parent' },
  { value: 'student', label: 'Student' },
  { value: 'teacher', label: 'Teacher / Tutor' },
  { value: 'admin', label: 'Branch Admin' },
];

const ROLE_BADGE_MAP = {
  owner: { label: 'Institute Owner', variant: 'info' },
  admin: { label: 'Branch Admin', variant: 'info' },
  teacher: { label: 'Tutor', variant: 'default' },
  student: { label: 'Student', variant: 'secondary' },
  parent: { label: 'Parent', variant: 'success' },
};

const STATUS_BADGE_MAP = {
  active: { label: 'Active', variant: 'success' },
  inactive: { label: 'Inactive', variant: 'secondary' },
  suspended: { label: 'Suspended', variant: 'warning' },
  archived: { label: 'Archived', variant: 'secondary' },
  pending: { label: 'Pending', variant: 'info' },
};

const INITIAL_FORM = {
  fullName: '',
  email: '',
  password: '',
  role: 'parent',
  phone: '',
  preferredLanguage: 'en',
};

export const UserListPage = () => {
  const { user: currentUser } = useAuth();
  const { addToast } = useToast();

  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const [linkUserTarget, setLinkUserTarget] = useState(null);
  const [studentChoices, setStudentChoices] = useState([]);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [linkingStudent, setLinkingStudent] = useState(false);
  const [linkError, setLinkError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [formData, setFormData] = useState(INITIAL_FORM);
  const [formError, setFormError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const [statusConfirm, setStatusConfirm] = useState(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true);
      setErrorState(null);
      const data = await listUsers({
        search: search || undefined,
        role: roleFilter || undefined,
        status: statusFilter || undefined,
        page,
        limit: 20,
      });
      setUsers(data.users || []);
      setPagination(data.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 });
    } catch (err) {
      setErrorState(describeError(err));
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter, statusFilter, page]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const openCreateModal = () => {
    setEditingUser(null);
    setFormData(INITIAL_FORM);
    setFormError(null);
    setFieldErrors({});
    setModalOpen(true);
  };

  const openEditModal = (target) => {
    setEditingUser(target);
    setFormData({
      fullName: target.fullName || '',
      email: target.email || '',
      password: '',
      role: target.role,
      phone: target.phone || '',
      preferredLanguage: target.preferredLanguage || 'en',
    });
    setFormError(null);
    setFieldErrors({});
    setModalOpen(true);
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      setFormError(null);
      setFieldErrors({});
      if (editingUser) {
        const payload = {
          fullName: formData.fullName.trim(),
          phone: formData.phone.trim(),
          preferredLanguage: formData.preferredLanguage,
        };
        if (editingUser.role !== 'owner' && String(editingUser.id) !== String(currentUser?.id)) {
          payload.role = formData.role;
        }
        await updateUser(editingUser.id, payload);
        addToast('User updated.', 'success');
      } else {
        await createUser({
          fullName: formData.fullName.trim(),
          email: formData.email.trim(),
          password: formData.password,
          role: formData.role,
          phone: formData.phone.trim(),
          preferredLanguage: formData.preferredLanguage,
        });
        addToast('User account created.', 'success');
      }
      setModalOpen(false);
      await fetchUsers();
    } catch (err) {
      const parsed = describeError(err);
      setFormError(parsed.message);
      setFieldErrors(parsed.fieldErrors || {});
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmStatusChange = async () => {
    if (!statusConfirm) return;
    try {
      setUpdatingStatus(true);
      await changeUserStatus(statusConfirm.user.id, statusConfirm.nextStatus);
      addToast(`User marked as ${statusConfirm.nextStatus}.`, 'success');
      setStatusConfirm(null);
      await fetchUsers();
    } catch (err) {
      addToast(describeError(err).message, 'error');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const openLinkStudentModal = async (u) => {
    setLinkUserTarget(u);
    setSelectedStudentId('');
    setLinkError(null);
    try {
      const data = await listStudents({ status: 'active', limit: 50 });
      setStudentChoices(data.students || []);
    } catch {
      setStudentChoices([]);
    }
  };

  const handleLinkStudentSubmit = async (e) => {
    e.preventDefault();
    if (!linkUserTarget || !selectedStudentId) {
      setLinkError('Choose an active student profile to link.');
      return;
    }
    try {
      setLinkingStudent(true);
      setLinkError(null);
      await linkStudentAccount(linkUserTarget.id, selectedStudentId);
      addToast('Student profile linked.', 'success');
      setLinkUserTarget(null);
      await fetchUsers();
    } catch (err) {
      setLinkError(describeError(err).message);
    } finally {
      setLinkingStudent(false);
    }
  };

  const handleUnlinkStudent = async (u) => {
    try {
      await unlinkStudentAccount(u.id);
      addToast('Student profile unlinked.', 'success');
      await fetchUsers();
    } catch (err) {
      addToast(describeError(err).message, 'error');
    }
  };

  if (errorState?.kind === 'forbidden') {
    return (
      <DashboardLayout>
        <EmptyState
          headingLevel={2}
          title="User management is not available for your role"
          description="Only institute administrators can provision or manage institute login accounts."
          action={<Link to="/dashboard" className="text-sm font-medium text-primary-700 hover:underline">Go to my dashboard</Link>}
        />
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <PageTitle
            title="Institute Users"
            subtitle="Provision login accounts for parents, students, tutors, and branch administrators"
          />
          <Button variant="primary" onClick={openCreateModal}>Provision User</Button>
        </div>

        <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-3 shadow-card sm:flex-row">
          <div className="w-full sm:w-72">
            <SearchInput
              value={search}
              aria-label="Search institute users"
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Search name, email or phone..."
            />
          </div>
          <div className="w-full sm:w-44">
            <Select
              aria-label="Filter by role"
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setPage(1);
              }}
              options={[
                { value: '', label: 'All Roles' },
                { value: 'owner', label: 'Institute Owner' },
                ...ROLE_OPTIONS,
              ]}
            />
          </div>
          <div className="w-full sm:w-44">
            <Select
              aria-label="Filter by account status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              options={[
                { value: '', label: 'All Statuses' },
                { value: 'active', label: 'Active' },
                { value: 'inactive', label: 'Inactive' },
                { value: 'suspended', label: 'Suspended' },
              ]}
            />
          </div>
        </div>

        {errorState && (
          <Alert variant="error" title="Could not load users">
            <p>{errorState.message}</p>
          </Alert>
        )}

        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : users.length === 0 ? (
          <EmptyState
            title="No matching users"
            description={search || roleFilter || statusFilter ? 'Adjust your filters to see matching accounts.' : 'No institute accounts found.'}
          />
        ) : (
          <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-sm">
            <Table aria-label="Institute users">
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((u) => {
                  const roleMeta = ROLE_BADGE_MAP[u.role] || { label: u.role, variant: 'default' };
                  const statusMeta = STATUS_BADGE_MAP[u.status] || { label: u.status, variant: 'default' };
                  const isSelf = String(u.id) === String(currentUser?.id);
                  const isProtected = u.role === 'owner' || u.role === 'super_admin';

                  return (
                    <TableRow key={u.id}>
                      <TableCell className="font-medium text-slate-900">
                        {u.fullName}
                        {isSelf && <span className="ml-2 text-xs text-slate-500">(You)</span>}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant={roleMeta.variant}>{roleMeta.label}</Badge>
                          {u.role === 'student' && (
                            <Badge variant={u.linkedStudentId ? 'success' : 'default'}>
                              {u.linkedStudentId ? 'Student linked' : 'Unlinked'}
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>{u.email || '—'}</TableCell>
                      <TableCell>{u.phone || '—'}</TableCell>
                      <TableCell>
                        <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                      </TableCell>
                      <TableCell className="text-right space-x-2">
                        {u.role === 'student' && u.status === 'active' && (
                          u.linkedStudentId ? (
                            <Button variant="ghost" size="sm" onClick={() => handleUnlinkStudent(u)}>
                              Unlink Student
                            </Button>
                          ) : (
                            <Button variant="secondary" size="sm" onClick={() => openLinkStudentModal(u)}>
                              Link Student
                            </Button>
                          )
                        )}
                        <Button variant="secondary" size="sm" onClick={() => openEditModal(u)}>
                          Edit
                        </Button>
                        {!isSelf && !isProtected && (
                          <Button
                            variant={u.status === 'active' ? 'ghost' : 'primary'}
                            size="sm"
                            onClick={() =>
                              setStatusConfirm({
                                user: u,
                                nextStatus: u.status === 'active' ? 'inactive' : 'active',
                              })
                            }
                          >
                            {u.status === 'active' ? 'Deactivate' : 'Activate'}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>

            {pagination.totalPages > 1 && (
              <div className="p-4 border-t border-slate-200 flex justify-between items-center text-sm text-slate-600">
                <span>Page {pagination.page} of {pagination.totalPages}</span>
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={pagination.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={pagination.page >= pagination.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <Modal
        isOpen={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={editingUser ? 'Edit User Account' : 'Provision User Account'}
        size="md"
      >
        <form onSubmit={handleFormSubmit} className="space-y-4">
          {formError && <Alert variant="error">{formError}</Alert>}

          <Input
            label="Full Name"
            value={formData.fullName}
            onChange={(e) => setFormData((prev) => ({ ...prev, fullName: e.target.value }))}
            error={fieldErrors.fullName}
            required
          />

          {!editingUser && (
            <>
              <Input
                label="Email Address"
                type="email"
                value={formData.email}
                onChange={(e) => setFormData((prev) => ({ ...prev, email: e.target.value }))}
                error={fieldErrors.email}
                required
              />
              <PasswordInput
                label="Initial Password"
                value={formData.password}
                onChange={(e) => setFormData((prev) => ({ ...prev, password: e.target.value }))}
                error={fieldErrors.password}
                placeholder="At least 8 characters"
                required
              />
            </>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Phone Number"
              value={formData.phone}
              onChange={(e) => setFormData((prev) => ({ ...prev, phone: e.target.value }))}
              error={fieldErrors.phone}
              placeholder="10-digit mobile number"
            />
            <Select
              label="Preferred Language"
              value={formData.preferredLanguage}
              onChange={(e) => setFormData((prev) => ({ ...prev, preferredLanguage: e.target.value }))}
              options={[
                { value: 'en', label: 'English' },
                { value: 'hi', label: 'Hindi' },
              ]}
            />
          </div>

          {(!editingUser || (editingUser.role !== 'owner' && String(editingUser.id) !== String(currentUser?.id))) && (
            <Select
              label="Role"
              value={formData.role}
              onChange={(e) => setFormData((prev) => ({ ...prev, role: e.target.value }))}
              error={fieldErrors.role}
              options={ROLE_OPTIONS}
            />
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Saving...' : editingUser ? 'Save Changes' : 'Create Account'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmationDialog
        isOpen={!!statusConfirm}
        onClose={() => !updatingStatus && setStatusConfirm(null)}
        onConfirm={handleConfirmStatusChange}
        title={statusConfirm?.nextStatus === 'inactive' ? 'Deactivate User Account' : 'Activate User Account'}
        message={
          statusConfirm?.nextStatus === 'inactive'
            ? `Deactivate ${statusConfirm?.user?.fullName}? They will not be able to sign in until reactivated.`
            : `Reactivate ${statusConfirm?.user?.fullName}'s login access?`
        }
        confirmText={statusConfirm?.nextStatus === 'inactive' ? 'Deactivate' : 'Activate'}
        isDangerous={statusConfirm?.nextStatus === 'inactive'}
        isLoading={updatingStatus}
      />

      <Modal
        isOpen={!!linkUserTarget}
        onClose={() => !linkingStudent && setLinkUserTarget(null)}
        title={`Link Student Profile — ${linkUserTarget?.fullName || ''}`}
        size="md"
      >
        <form onSubmit={handleLinkStudentSubmit} className="space-y-4">
          {linkError && <Alert variant="error" message={linkError} />}
          <Select
            label="Active Student Profile"
            value={selectedStudentId}
            onChange={(e) => setSelectedStudentId(e.target.value)}
            options={[
              { value: '', label: 'Select a student profile...' },
              ...studentChoices.map((s) => ({ value: s.id, label: `${s.fullName} (${s.admissionNumber})` })),
            ]}
          />
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setLinkUserTarget(null)} disabled={linkingStudent}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={linkingStudent} disabled={linkingStudent}>
              Link Student
            </Button>
          </div>
        </form>
      </Modal>
    </DashboardLayout>
  );
};

export default UserListPage;
