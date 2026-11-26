// client/src/components/tutors/TutorAccountLinkPanel.jsx
// Displays portal login status for a tutor profile and lets authorized institute admins link/provision or unlink a login user.

import React, { useState } from 'react';
import { Button, Card } from '../ui';
import { Input, PasswordInput, Select } from '../forms';
import { Alert, ConfirmationDialog, Modal, useToast } from '../feedback';
import { Badge } from '../data-display';
import { listUsers } from '../../services/userService';
import { linkTutorAccount, unlinkTutorAccount, describeError } from '../../services/tutorService';

export const TutorAccountLinkPanel = ({ tutor, onChanged }) => {
  const toast = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [mode, setMode] = useState('provision');
  const [teacherUsers, setTeacherUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [form, setForm] = useState({ fullName: '', email: '', password: '', phone: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [unlinking, setUnlinking] = useState(false);

  const canManage = Boolean(tutor?.permissions?.manageAccountLink);
  const linkedUser = tutor?.linkedUser || null;

  const openModal = async () => {
    setMode('provision');
    setSelectedUserId('');
    setForm({
      fullName: tutor?.fullName || '',
      email: tutor?.email || '',
      password: '',
      phone: tutor?.phone || '',
    });
    setError(null);
    setFieldErrors({});
    setModalOpen(true);
    try {
      setLoadingUsers(true);
      const data = await listUsers({ role: 'teacher', status: 'active', limit: 100 });
      setTeacherUsers(data.users || []);
    } catch {
      setTeacherUsers([]);
    } finally {
      setLoadingUsers(false);
    }
  };

  const handleLink = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      setError(null);
      setFieldErrors({});
      let payload;
      if (mode === 'existing') {
        if (!selectedUserId) {
          setFieldErrors({ userId: 'Select a teacher user account.' });
          return;
        }
        payload = { userId: selectedUserId };
      } else {
        payload = {
          email: form.email.trim(),
          password: form.password,
          ...(form.fullName.trim() ? { fullName: form.fullName.trim() } : {}),
          ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
        };
      }
      const updated = await linkTutorAccount(tutor.id, payload);
      toast.success('Teacher portal login linked.');
      setModalOpen(false);
      if (onChanged) onChanged(updated);
    } catch (err) {
      const info = describeError(err);
      setError(info.message);
      setFieldErrors(info.fieldErrors || {});
    } finally {
      setSaving(false);
    }
  };

  const handleUnlink = async () => {
    try {
      setUnlinking(true);
      const updated = await unlinkTutorAccount(tutor.id, 'Unlinked by institute administrator');
      toast.success('Teacher portal login unlinked.');
      setConfirmUnlink(false);
      if (onChanged) onChanged(updated);
    } catch (err) {
      toast.error(describeError(err).message);
    } finally {
      setUnlinking(false);
    }
  };

  return (
    <>
      <Card>
        <Card.Header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-900">Portal Login Account</h2>
            <Badge variant={tutor?.linked ? 'success' : 'default'}>{tutor?.linked ? 'Linked' : 'Not linked'}</Badge>
          </div>
          {canManage && !tutor?.archived && (
            tutor?.linked ? (
              <Button variant="secondary" size="sm" onClick={() => setConfirmUnlink(true)}>Unlink Account</Button>
            ) : (
              <Button variant="primary" size="sm" onClick={openModal}>Link Portal Login</Button>
            )
          )}
        </Card.Header>
        <Card.Body>
          {tutor?.linked ? (
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 text-sm">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Account Name</dt>
                <dd className="mt-0.5 text-slate-900">{linkedUser?.fullName || 'Linked teacher user'}</dd>
              </div>
              {'email' in (linkedUser || {}) && (
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Login Email</dt>
                  <dd className="mt-0.5 break-all text-slate-900">{linkedUser.email || '—'}</dd>
                </div>
              )}
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Role</dt>
                <dd className="mt-0.5 text-slate-900">{linkedUser?.role || 'teacher'}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Status</dt>
                <dd className="mt-0.5 text-slate-900">{linkedUser?.status || 'active'}</dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm text-slate-600">
              No login account is linked yet. Link or provision a teacher account so this tutor can view assigned timetables and mark attendance.
            </p>
          )}
        </Card.Body>
      </Card>

      <Modal isOpen={modalOpen} onClose={() => !saving && setModalOpen(false)} title="Link Teacher Portal Login" size="md">
        <form onSubmit={handleLink} className="space-y-4">
          {error && <Alert variant="error" message={error} />}
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant={mode === 'provision' ? 'primary' : 'secondary'} onClick={() => setMode('provision')}>
              Create New Teacher Login
            </Button>
            <Button type="button" size="sm" variant={mode === 'existing' ? 'primary' : 'secondary'} onClick={() => setMode('existing')}>
              Link Existing Teacher User
            </Button>
          </div>

          {mode === 'provision' ? (
            <div className="space-y-4">
              <Input
                label="Account Full Name"
                value={form.fullName}
                onChange={(e) => setForm((p) => ({ ...p, fullName: e.target.value }))}
                error={fieldErrors.fullName}
              />
              <Input
                label="Login Email"
                type="email"
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                error={fieldErrors.email}
                required
              />
              <PasswordInput
                label="Initial Password"
                value={form.password}
                onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                error={fieldErrors.password}
                placeholder="At least 8 characters"
                required
              />
              <Input
                label="Account Phone (Optional)"
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                error={fieldErrors.phone}
                placeholder="10-digit mobile number"
              />
            </div>
          ) : (
            <Select
              label="Active Teacher Users in Institute"
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              error={fieldErrors.userId}
              disabled={loadingUsers}
              options={[
                { value: '', label: loadingUsers ? 'Loading teacher accounts…' : 'Select a teacher user account…' },
                ...teacherUsers.map((u) => ({ value: u.id, label: `${u.fullName} (${u.email})` })),
              ]}
            />
          )}

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="primary" isLoading={saving} disabled={saving}>Save Link</Button>
          </div>
        </form>
      </Modal>

      <ConfirmationDialog
        isOpen={confirmUnlink}
        onClose={() => !unlinking && setConfirmUnlink(false)}
        onConfirm={handleUnlink}
        title="Unlink Teacher Portal Account"
        message={`Unlink the login account from ${tutor?.fullName}? They will no longer be able to access teacher timetable or attendance tasks until re-linked.`}
        confirmText="Unlink Account"
        isDangerous
        isLoading={unlinking}
      />
    </>
  );
};

export default TutorAccountLinkPanel;
