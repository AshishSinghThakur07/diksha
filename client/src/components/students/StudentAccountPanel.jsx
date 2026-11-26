// client/src/components/students/StudentAccountPanel.jsx
// Lets an institute administrator (user.* authority) view, provision, link, or unlink a student's portal login account.

import React, { useCallback, useEffect, useState } from 'react';
import { Button, Card } from '../ui';
import { Input, PasswordInput, Select } from '../forms';
import { Alert, ConfirmationDialog, Modal, useToast } from '../feedback';
import { Badge } from '../data-display';
import { useAuth } from '../../context/AuthContext';
import { createUser, listUsers, linkStudentAccount, unlinkStudentAccount, describeError } from '../../services/userService';

export const StudentAccountPanel = ({ student }) => {
  const { user: currentUser } = useAuth();
  const toast = useToast();
  const canManage = Boolean(currentUser) && currentUser.role === 'owner';

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [mode, setMode] = useState('provision');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [form, setForm] = useState({ fullName: '', email: '', password: '', phone: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [unlinking, setUnlinking] = useState(false);

  const loadStudentUsers = useCallback(async () => {
    if (!canManage || !student?.id) return;
    try {
      setLoading(true);
      const data = await listUsers({ role: 'student', limit: 100 });
      setUsers(data.users || []);
    } catch {
      setUsers([]);
    } finally {
      setLoading(false);
    }
  }, [canManage, student?.id]);

  useEffect(() => {
    loadStudentUsers();
  }, [loadStudentUsers]);

  if (!canManage) return null;

  const linkedUser = users.find((u) => String(u.linkedStudentId || '') === String(student.id)) || null;
  const availableUsers = users.filter((u) => u.status === 'active' && !u.linkedStudentId);

  const openModal = () => {
    setMode('provision');
    setSelectedUserId('');
    setForm({
      fullName: student.fullName || '',
      email: student.email || '',
      password: '',
      phone: student.phone || '',
    });
    setError(null);
    setFieldErrors({});
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      setError(null);
      setFieldErrors({});
      if (mode === 'existing') {
        if (!selectedUserId) {
          setFieldErrors({ userId: 'Select an unlinked student user account.' });
          return;
        }
        await linkStudentAccount(selectedUserId, student.id);
      } else {
        const created = await createUser({
          fullName: (form.fullName || student.fullName || 'Student').trim(),
          email: form.email.trim(),
          password: form.password,
          role: 'student',
          ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
          preferredLanguage: 'en',
        });
        await linkStudentAccount(created.id, student.id);
      }
      toast.success('Student portal login linked.');
      setModalOpen(false);
      await loadStudentUsers();
    } catch (err) {
      const info = describeError(err);
      setError(info.message);
      setFieldErrors(info.fieldErrors || {});
    } finally {
      setSaving(false);
    }
  };

  const handleUnlink = async () => {
    if (!linkedUser) return;
    try {
      setUnlinking(true);
      await unlinkStudentAccount(linkedUser.id, 'Unlinked from student profile');
      toast.success('Student portal login unlinked.');
      setConfirmUnlink(false);
      await loadStudentUsers();
    } catch (err) {
      toast.error(describeError(err).message);
    } finally {
      setUnlinking(false);
    }
  };

  return (
    <>
      <Card className="mt-6">
        <Card.Header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-900">Student Portal Account</h2>
            <Badge variant={linkedUser ? 'success' : 'default'}>{linkedUser ? 'Linked' : 'Not linked'}</Badge>
          </div>
          {!student.archived && (
            linkedUser ? (
              <Button variant="secondary" size="sm" onClick={() => setConfirmUnlink(true)}>Unlink Account</Button>
            ) : student.status === 'active' ? (
              <Button variant="primary" size="sm" onClick={openModal} disabled={loading}>Link Portal Login</Button>
            ) : null
          )}
        </Card.Header>
        <Card.Body>
          {loading ? (
            <p className="text-sm text-slate-500">Checking linked student login…</p>
          ) : linkedUser ? (
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 text-sm">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Account Name</dt>
                <dd className="mt-0.5 text-slate-900">{linkedUser.fullName}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Login Email</dt>
                <dd className="mt-0.5 break-all text-slate-900">{linkedUser.email || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Phone</dt>
                <dd className="mt-0.5 text-slate-900">{linkedUser.phone || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Account Status</dt>
                <dd className="mt-0.5 text-slate-900">{linkedUser.status}</dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm text-slate-600">
              No student login account is linked yet. Link a student user account so this student can sign in to view their timetable and attendance.
            </p>
          )}
        </Card.Body>
      </Card>

      <Modal isOpen={modalOpen} onClose={() => !saving && setModalOpen(false)} title="Link Student Portal Login" size="md">
        <form onSubmit={handleSave} className="space-y-4">
          {error && <Alert variant="error" message={error} />}
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant={mode === 'provision' ? 'primary' : 'secondary'} onClick={() => setMode('provision')}>
              Create New Student Login
            </Button>
            <Button type="button" size="sm" variant={mode === 'existing' ? 'primary' : 'secondary'} onClick={() => setMode('existing')}>
              Link Existing Student User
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
              label="Unlinked Active Student Users"
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              error={fieldErrors.userId}
              options={[
                { value: '', label: 'Select a student user account…' },
                ...availableUsers.map((u) => ({ value: u.id, label: `${u.fullName} (${u.email})` })),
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
        title="Unlink Student Portal Account"
        message={`Unlink ${linkedUser?.fullName || 'this user account'} from ${student.fullName}?`}
        confirmText="Unlink Account"
        isDangerous
        isLoading={unlinking}
      />
    </>
  );
};

export default StudentAccountPanel;
