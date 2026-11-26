// client/src/pages/timetables/TimetablePage.jsx
// /dashboard/timetables — Role-aware Timetable Management (Admin CRUD + Conflict Detection) and
// Read-only schedules for Teacher, Student, and Parent roles.

import React, { useCallback, useEffect, useState } from 'react';
import { DashboardLayout } from '../../layouts';
import { useAuth } from '../../context/AuthContext';
import { Button, PageTitle } from '../../components/ui';
import { Input, Select } from '../../components/forms';
import { Skeleton } from '../../components/data-display';
import { Alert, ConfirmationDialog, Modal, useToast } from '../../components/feedback';
import { TimetableGrid, DAYS, getTodayDayKey } from '../../components/timetables/TimetableGrid';
import {
  listTimetables,
  createTimetable,
  updateTimetable,
  deleteTimetable,
  checkTimetableConflicts,
  getMyTeacherTimetable,
  getMyStudentTimetable,
  getMyParentChildrenTimetables,
  exportTimetableCsv,
  describeError,
} from '../../services/timetableService';
import { listBatches } from '../../services/batchService';
import { listTutors } from '../../services/tutorService';
import { listSubjects } from '../../services/subjectService';
import { listAcademicSessions } from '../../services/academicSessionService';

const INITIAL_FORM = {
  academicSessionId: '',
  batchId: '',
  subjectId: '',
  teacherId: '',
  entryType: 'class',
  title: '',
  room: '',
  dayOfWeek: 'MONDAY',
  startTime: '09:00',
  endTime: '10:00',
  description: '',
  status: 'active',
};

export const TimetablePage = () => {
  const { user } = useAuth();
  const { addToast } = useToast();
  const canManage = ['owner', 'admin'].includes(user?.role);

  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState(null);
  const [entries, setEntries] = useState([]);
  const [parentChildren, setParentChildren] = useState([]);
  const [selectedChildId, setSelectedChildId] = useState('');

  const [viewMode, setViewMode] = useState('weekly');
  const [selectedDay, setSelectedDay] = useState(getTodayDayKey());

  // Admin filters & reference catalogs
  const [filters, setFilters] = useState({ batchId: '', teacherId: '', subjectId: '', dayOfWeek: '' });
  const [batches, setBatches] = useState([]);
  const [tutors, setTutors] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [sessions, setSessions] = useState([]);

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [formData, setFormData] = useState(INITIAL_FORM);
  const [conflicts, setConflicts] = useState([]);
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setErrorState(null);

      if (canManage) {
        const [ttRes, batchRes, tutorRes, subjRes, sessRes] = await Promise.all([
          listTimetables(filters),
          listBatches({ limit: 100 }).catch(() => ({ batches: [] })),
          listTutors({ limit: 100 }).catch(() => ({ tutors: [] })),
          listSubjects({ limit: 100 }).catch(() => ({ subjects: [] })),
          listAcademicSessions({ limit: 50 }).catch(() => ({ sessions: [] })),
        ]);
        setEntries(ttRes.timetables || []);
        setBatches(batchRes.batches || []);
        setTutors(tutorRes.tutors || []);
        setSubjects(subjRes.subjects || []);
        setSessions(sessRes.sessions || []);
      } else if (user?.role === 'teacher') {
        const res = await getMyTeacherTimetable();
        setEntries(res.timetables || []);
      } else if (user?.role === 'student') {
        const res = await getMyStudentTimetable();
        setEntries(res.timetables || []);
      } else if (user?.role === 'parent') {
        const res = await getMyParentChildrenTimetables();
        const kids = res.children || [];
        setParentChildren(kids);
        const activeId = kids.some((k) => k.studentId === selectedChildId) ? selectedChildId : (kids[0]?.studentId || '');
        setSelectedChildId(activeId);
        const activeChild = kids.find((k) => k.studentId === activeId);
        setEntries(activeChild ? activeChild.timetables : []);
      }
    } catch (err) {
      setErrorState(describeError(err));
    } finally {
      setLoading(false);
    }
  }, [canManage, user?.role, filters, selectedChildId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Live conflict check when admin edits time/batch/teacher/room in modal
  useEffect(() => {
    if (!modalOpen || !canManage || !formData.batchId || !formData.dayOfWeek || !formData.startTime || !formData.endTime) {
      setConflicts([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await checkTimetableConflicts({
          excludeId: editing?.id,
          academicSessionId: formData.academicSessionId || undefined,
          batchId: formData.batchId,
          teacherId: formData.teacherId || undefined,
          room: formData.room || undefined,
          dayOfWeek: formData.dayOfWeek,
          startTime: formData.startTime,
          endTime: formData.endTime,
        });
        setConflicts(res.conflicts || []);
      } catch {
        setConflicts([]);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [modalOpen, canManage, editing?.id, formData]);

  const openCreateModal = () => {
    setEditing(null);
    setFormData({ ...INITIAL_FORM, batchId: batches[0]?.id || '' });
    setFormError(null);
    setConflicts([]);
    setModalOpen(true);
  };

  const openEditModal = (item) => {
    setEditing(item);
    setFormData({
      academicSessionId: item.academicSessionId || '',
      batchId: item.batchId || '',
      subjectId: item.subjectId || '',
      teacherId: item.teacherId || '',
      entryType: item.entryType || 'class',
      title: item.title || '',
      room: item.room || '',
      dayOfWeek: item.dayOfWeek,
      startTime: item.startTime,
      endTime: item.endTime,
      description: item.description || '',
      status: item.status || 'active',
    });
    setFormError(null);
    setConflicts([]);
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      setFormError(null);
      const payload = {
        academicSessionId: formData.academicSessionId || null,
        batchId: formData.batchId,
        subjectId: formData.subjectId || null,
        teacherId: formData.teacherId || null,
        entryType: formData.entryType,
        title: formData.title.trim(),
        room: formData.room.trim(),
        dayOfWeek: formData.dayOfWeek,
        startTime: formData.startTime,
        endTime: formData.endTime,
        description: formData.description.trim(),
        status: formData.status,
      };
      if (editing) {
        await updateTimetable(editing.id, payload);
        addToast('Timetable entry updated.', 'success');
      } else {
        await createTimetable(payload);
        addToast('Timetable entry created.', 'success');
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(describeError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirm) return;
    try {
      setSaving(true);
      await deleteTimetable(deleteConfirm.id);
      setDeleteConfirm(null);
      addToast('Timetable entry deleted.', 'success');
      await loadData();
    } catch (err) {
      addToast(describeError(err).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const activeEntries = user?.role === 'parent'
    ? (parentChildren.find((k) => k.studentId === selectedChildId)?.timetables || [])
    : entries;

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <PageTitle
            title="Timetable"
            subtitle={canManage ? 'Create, schedule, and manage conflict-free weekly timetables' : 'Your weekly class schedule'}
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => window.print()}>
              Print
            </Button>
            <Button variant="secondary" size="sm" onClick={() => exportTimetableCsv(activeEntries)} disabled={activeEntries.length === 0}>
              Export CSV
            </Button>
            {canManage && (
              <Button variant="primary" onClick={openCreateModal}>
                Add Schedule Entry
              </Button>
            )}
          </div>
        </div>

        {/* View Mode + Role/Admin Filters */}
        <div className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex gap-2">
            <Button size="sm" variant={viewMode === 'weekly' ? 'primary' : 'secondary'} onClick={() => setViewMode('weekly')}>
              Weekly
            </Button>
            <Button size="sm" variant={viewMode === 'daily' ? 'primary' : 'secondary'} onClick={() => setViewMode('daily')}>
              Daily
            </Button>
          </div>

          {viewMode === 'daily' && (
            <div className="w-40">
              <Select
                value={selectedDay}
                onChange={(e) => setSelectedDay(e.target.value)}
                options={DAYS.map((d) => ({ value: d.key, label: d.label }))}
              />
            </div>
          )}

          {user?.role === 'parent' && parentChildren.length > 0 && (
            <div className="w-64">
              <Select
                value={selectedChildId}
                onChange={(e) => setSelectedChildId(e.target.value)}
                options={parentChildren.map((k) => ({ value: k.studentId, label: `${k.fullName} (${k.admissionNumber})` }))}
              />
            </div>
          )}

          {canManage && (
            <>
              <div className="w-44">
                <Select
                  value={filters.batchId}
                  onChange={(e) => setFilters((f) => ({ ...f, batchId: e.target.value }))}
                  options={[{ value: '', label: 'All Batches' }, ...batches.map((b) => ({ value: b.id, label: b.name }))]}
                />
              </div>
              <div className="w-44">
                <Select
                  value={filters.teacherId}
                  onChange={(e) => setFilters((f) => ({ ...f, teacherId: e.target.value }))}
                  options={[{ value: '', label: 'All Teachers' }, ...tutors.map((t) => ({ value: t.id, label: t.fullName }))]}
                />
              </div>
              <div className="w-44">
                <Select
                  value={filters.subjectId}
                  onChange={(e) => setFilters((f) => ({ ...f, subjectId: e.target.value }))}
                  options={[{ value: '', label: 'All Subjects' }, ...subjects.map((s) => ({ value: s.id, label: s.name }))]}
                />
              </div>
            </>
          )}
        </div>

        {errorState && <Alert variant="error">{errorState.message}</Alert>}

        {loading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Skeleton className="h-48 w-full rounded-xl" />
            <Skeleton className="h-48 w-full rounded-xl" />
            <Skeleton className="h-48 w-full rounded-xl" />
          </div>
        ) : (
          <TimetableGrid
            entries={activeEntries}
            viewMode={viewMode}
            selectedDay={selectedDay}
            canManage={canManage}
            onEdit={openEditModal}
            onDelete={setDeleteConfirm}
          />
        )}
      </div>

      {/* Create / Edit Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={editing ? 'Edit Timetable Entry' : 'Create Timetable Entry'}
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && <Alert variant="error">{formError}</Alert>}
          {conflicts.length > 0 && (
            <Alert variant="warning" title="Scheduling Conflict Detected">
              <ul className="list-disc pl-4 text-xs">
                {conflicts.map((c, i) => <li key={i}>{c.message}</li>)}
              </ul>
            </Alert>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label="Batch"
              value={formData.batchId}
              onChange={(e) => setFormData((p) => ({ ...p, batchId: e.target.value }))}
              options={[{ value: '', label: 'Select batch...' }, ...batches.map((b) => ({ value: b.id, label: `${b.name} (${b.batchCode})` }))]}
              required
            />
            <Select
              label="Academic Session (Optional)"
              value={formData.academicSessionId}
              onChange={(e) => setFormData((p) => ({ ...p, academicSessionId: e.target.value }))}
              options={[{ value: '', label: 'Recurring / All Sessions' }, ...sessions.map((s) => ({ value: s.id, label: `${s.name} (${s.sessionCode})` }))]}
            />
            <Select
              label="Subject (Optional)"
              value={formData.subjectId}
              onChange={(e) => setFormData((p) => ({ ...p, subjectId: e.target.value }))}
              options={[{ value: '', label: 'None / Special' }, ...subjects.map((s) => ({ value: s.id, label: s.name }))]}
            />
            <Select
              label="Teacher (Optional)"
              value={formData.teacherId}
              onChange={(e) => setFormData((p) => ({ ...p, teacherId: e.target.value }))}
              options={[{ value: '', label: 'Unassigned' }, ...tutors.map((t) => ({ value: t.id, label: t.fullName }))]}
            />
            <Select
              label="Day of Week"
              value={formData.dayOfWeek}
              onChange={(e) => setFormData((p) => ({ ...p, dayOfWeek: e.target.value }))}
              options={DAYS.map((d) => ({ value: d.key, label: d.label }))}
            />
            <Select
              label="Entry Type"
              value={formData.entryType}
              onChange={(e) => setFormData((p) => ({ ...p, entryType: e.target.value }))}
              options={[
                { value: 'class', label: 'Class' },
                { value: 'break', label: 'Break' },
                { value: 'special', label: 'Special Session' },
              ]}
            />
            <Input
              label="Start Time (HH:MM)"
              type="time"
              value={formData.startTime}
              onChange={(e) => setFormData((p) => ({ ...p, startTime: e.target.value }))}
              required
            />
            <Input
              label="End Time (HH:MM)"
              type="time"
              value={formData.endTime}
              onChange={(e) => setFormData((p) => ({ ...p, endTime: e.target.value }))}
              required
            />
            <Input
              label="Classroom / Room"
              value={formData.room}
              onChange={(e) => setFormData((p) => ({ ...p, room: e.target.value }))}
              placeholder="e.g. Room 101"
            />
            <Select
              label="Status"
              value={formData.status}
              onChange={(e) => setFormData((p) => ({ ...p, status: e.target.value }))}
              options={[
                { value: 'active', label: 'Active' },
                { value: 'inactive', label: 'Inactive' },
              ]}
            />
          </div>

          <Input
            label="Title / Instructions"
            value={formData.description}
            onChange={(e) => setFormData((p) => ({ ...p, description: e.target.value }))}
            placeholder="Optional notes or instructions..."
          />

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Entry'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmationDialog
        isOpen={!!deleteConfirm}
        onClose={() => !saving && setDeleteConfirm(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Timetable Entry"
        message="Remove this scheduled timetable entry permanently?"
        confirmText="Delete"
        isDangerous
        isLoading={saving}
      />
    </DashboardLayout>
  );
};

export default TimetablePage;
