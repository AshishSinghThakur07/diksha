// client/src/components/students/StudentGuardiansPanel.jsx
// Guardian management panel inside StudentDetailsPage (/dashboard/students/:studentId).
// Fails gracefully (renders nothing) when the caller holds student.read but not parent.read.

import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../ui';
import { Checkbox, Input, Select } from '../forms';
import { Badge, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../data-display';
import { Alert, ConfirmationDialog, Modal, useToast } from '../feedback';
import {
  listParents,
  getStudentGuardians,
  linkGuardian,
  updateGuardianRelationship,
  unlinkGuardian,
  describeError,
} from '../../services/parentService';

const RELATIONSHIP_LABELS = {
  MOTHER: 'Mother',
  FATHER: 'Father',
  LEGAL_GUARDIAN: 'Legal Guardian',
  OTHER_GUARDIAN: 'Other Guardian',
};

const RELATIONSHIP_OPTIONS = Object.entries(RELATIONSHIP_LABELS).map(([value, label]) => ({ value, label }));
const parentProfilePath = (id) =>
  (/^[a-f\d]{24}$/i.test(String(id || '')) ? ['/dashboard', 'parents', String(id)].join('/') : '/dashboard/parents');

export const StudentGuardiansPanel = ({ student }) => {
  const { user } = useAuth();
  const { addToast } = useToast();

  const [guardians, setGuardians] = useState([]);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [loadError, setLoadError] = useState(null);

  const [linkOpen, setLinkOpen] = useState(false);
  const [parentSearch, setParentSearch] = useState('');
  const [candidateParents, setCandidateParents] = useState([]);
  const [selectedParentId, setSelectedParentId] = useState('');
  const [relationshipType, setRelationshipType] = useState('MOTHER');
  const [isPrimary, setIsPrimary] = useState(false);
  const [isEmergencyContact, setIsEmergencyContact] = useState(false);
  const [linkError, setLinkError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const [editingRel, setEditingRel] = useState(null);
  const [unlinkConfirm, setUnlinkConfirm] = useState(null);

  const canManage = ['owner', 'admin'].includes(user?.role) && !student?.archived;

  const loadGuardians = useCallback(async () => {
    if (!student?.id) return;
    try {
      setLoading(true);
      setLoadError(null);
      setForbidden(false);
      const data = await getStudentGuardians(student.id);
      setGuardians(data || []);
    } catch (err) {
      const parsed = describeError(err);
      if (parsed.kind === 'forbidden') setForbidden(true);
      else setLoadError(parsed.message);
    } finally {
      setLoading(false);
    }
  }, [student?.id]);

  useEffect(() => {
    loadGuardians();
  }, [loadGuardians]);

  const loadCandidateParents = useCallback(async (searchText) => {
    try {
      const data = await listParents({ search: searchText || undefined, limit: 25 });
      setCandidateParents(data.parents || []);
    } catch {
      setCandidateParents([]);
    }
  }, []);

  const openLinkModal = () => {
    setLinkError(null);
    setSelectedParentId('');
    setParentSearch('');
    setRelationshipType('MOTHER');
    setIsPrimary(false);
    setIsEmergencyContact(false);
    setLinkOpen(true);
    loadCandidateParents('');
  };

  const handleLinkSubmit = async (e) => {
    e.preventDefault();
    if (!selectedParentId) {
      setLinkError('Please select a parent record.');
      return;
    }
    try {
      setSubmitting(true);
      setLinkError(null);
      await linkGuardian(student.id, {
        parentId: selectedParentId,
        relationshipType,
        isPrimary,
        isEmergencyContact,
      });
      setLinkOpen(false);
      addToast('Guardian linked to student.', 'success');
      await loadGuardians();
    } catch (err) {
      setLinkError(describeError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateSubmit = async (e) => {
    e.preventDefault();
    if (!editingRel) return;
    try {
      setSubmitting(true);
      await updateGuardianRelationship(student.id, editingRel.id, {
        relationshipType: editingRel.relationshipType,
        isPrimary: editingRel.isPrimary,
        isEmergencyContact: editingRel.isEmergencyContact,
      });
      setEditingRel(null);
      addToast('Guardian relationship updated.', 'success');
      await loadGuardians();
    } catch (err) {
      addToast(describeError(err).message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmUnlink = async () => {
    if (!unlinkConfirm) return;
    try {
      setSubmitting(true);
      await unlinkGuardian(student.id, unlinkConfirm.id, 'Unlinked from student profile');
      setUnlinkConfirm(null);
      addToast('Guardian unlinked from student.', 'success');
      await loadGuardians();
    } catch (err) {
      addToast(describeError(err).message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (forbidden) return null;

  return (
    <section className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Parents &amp; Guardians ({guardians.length})</h2>
          <p className="text-xs text-slate-500">Linked family guardians for this student</p>
        </div>
        {canManage && (
          <div className="flex gap-2">
            <Link to="/dashboard/parents/new">
              <Button variant="secondary" size="sm">New Parent</Button>
            </Link>
            <Button variant="primary" size="sm" onClick={openLinkModal}>
              Link Guardian
            </Button>
          </div>
        )}
      </div>

      {loadError && <Alert variant="error" className="mt-4">{loadError}</Alert>}

      {loading ? (
        <div className="mt-4 space-y-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : guardians.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">No guardians linked to this student yet.</p>
      ) : (
        <div className="mt-4">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeader>Guardian</TableHeader>
                <TableHeader>Contact</TableHeader>
                <TableHeader>Relationship</TableHeader>
                {canManage && <TableHeader className="text-right">Actions</TableHeader>}
              </TableRow>
            </TableHead>
            <TableBody>
              {guardians.map((g) => {
                const parent = g.parent;
                const label = RELATIONSHIP_LABELS[g.relationshipType] || g.relationshipType;
                return (
                  <TableRow key={g.id}>
                    <TableCell className="font-medium">
                      {parent ? (
                        <Link to={parentProfilePath(parent.id)} className="text-primary-600 hover:underline">
                          {parent.fullName}
                        </Link>
                      ) : (
                        <span>Parent {g.parentId}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-sm text-slate-600">
                      {parent?.phone || parent?.email || '—'}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>{label}</span>
                        {g.isPrimary && <Badge variant="info">Primary</Badge>}
                        {g.isEmergencyContact && <Badge variant="warning">Emergency</Badge>}
                      </div>
                    </TableCell>
                    {canManage && (
                      <TableCell className="text-right space-x-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            setEditingRel({
                              id: g.id,
                              parentName: parent?.fullName || 'Guardian',
                              relationshipType: g.relationshipType,
                              isPrimary: !!g.isPrimary,
                              isEmergencyContact: !!g.isEmergencyContact,
                            })
                          }
                        >
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setUnlinkConfirm({
                              id: g.id,
                              parentName: parent?.fullName || 'this guardian',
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
        </div>
      )}

      <Modal
        isOpen={linkOpen}
        onClose={() => !submitting && setLinkOpen(false)}
        title="Link Guardian to Student"
        size="md"
      >
        <form onSubmit={handleLinkSubmit} className="space-y-4">
          {linkError && <Alert variant="error">{linkError}</Alert>}

          <div className="flex gap-2 items-end">
            <div className="flex-1">
              <Input
                label="Search Parents"
                value={parentSearch}
                onChange={(e) => setParentSearch(e.target.value)}
                placeholder="Name, phone or email..."
              />
            </div>
            <Button type="button" variant="secondary" onClick={() => loadCandidateParents(parentSearch)}>
              Search
            </Button>
          </div>

          <Select
            label="Parent / Guardian Record"
            value={selectedParentId}
            onChange={(e) => setSelectedParentId(e.target.value)}
            options={[
              { value: '', label: 'Select a parent...' },
              ...candidateParents.map((p) => ({
                value: p.id,
                label: `${p.fullName}${p.phone ? ` (${p.phone})` : ''}`,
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

          <div className="space-y-2">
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
            <Button type="button" variant="secondary" onClick={() => setLinkOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? 'Linking...' : 'Link Guardian'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={!!editingRel}
        onClose={() => !submitting && setEditingRel(null)}
        title={editingRel ? `Edit Guardian — ${editingRel.parentName}` : 'Edit Guardian'}
        size="sm"
      >
        {editingRel && (
          <form onSubmit={handleUpdateSubmit} className="space-y-4">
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
              <Button type="button" variant="secondary" onClick={() => setEditingRel(null)} disabled={submitting}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={submitting}>
                {submitting ? 'Saving...' : 'Save'}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmationDialog
        isOpen={!!unlinkConfirm}
        onClose={() => !submitting && setUnlinkConfirm(null)}
        onConfirm={handleConfirmUnlink}
        title="Unlink Guardian"
        message={
          unlinkConfirm
            ? `Unlink ${unlinkConfirm.parentName} from ${student.fullName}? Relationship history is preserved.`
            : ''
        }
        confirmText="Unlink"
        isDangerous
        isLoading={submitting}
      />
    </section>
  );
};

export default StudentGuardiansPanel;
