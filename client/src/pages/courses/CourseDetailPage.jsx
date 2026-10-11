// client/src/pages/courses/CourseDetailPage.jsx
// /dashboard/courses/:courseId — course details, archive/restore, and the syllabus: attach a subject,
// reorder (move up/down — mobile-friendly, no drag required), detach (soft).

import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { DashboardLayout } from '../../layouts';
import { Button, Card, PageTitle } from '../../components/ui';
import { Select } from '../../components/forms';
import { Alert } from '../../components/feedback';
import { StatusBadge, EmptyState, Skeleton } from '../../components/data-display';
import {
  getCourse, archiveCourse, restoreCourse,
  listCourseSubjects, attachSubjectToCourse, reorderCourseSubjects, detachSubjectFromCourse,
  describeError,
} from '../../services/courseService';
import { listSubjects } from '../../services/subjectService';

const canManage = (role) => role === 'owner';

export const CourseDetailPage = () => {
  const { courseId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const mayManage = canManage(user?.role);

  const [course, setCourse] = useState(null);
  const [syllabus, setSyllabus] = useState([]);
  const [state, setState] = useState('loading'); // loading | ready | error
  const [error, setError] = useState(null);
  const [banner, setBanner] = useState(null);
  const [busyLinkId, setBusyLinkId] = useState(null);
  const [addSubjectId, setAddSubjectId] = useState('');
  const [availableSubjects, setAvailableSubjects] = useState([]);
  const [adding, setAdding] = useState(false);
  const [togglingArchive, setTogglingArchive] = useState(false);

  const load = useCallback(async () => {
    setState((s) => (s === 'ready' ? 'ready' : 'loading'));
    try {
      const [c, syl] = await Promise.all([getCourse(courseId), listCourseSubjects(courseId)]);
      setCourse(c);
      setSyllabus(syl.subjects);
      setState('ready');
    } catch (e) {
      setError(describeError(e));
      setState('error');
    }
  }, [courseId]);

  useEffect(() => { load(); }, [load]);

  // The subjects not already on this course's syllabus, for the "add subject" picker.
  useEffect(() => {
    if (!mayManage) return;
    let active = true;
    listSubjects({ status: 'active', limit: 100 })
      .then((data) => {
        if (!active) return;
        const onSyllabus = new Set(syllabus.map((s) => s.subjectId));
        setAvailableSubjects(data.subjects.filter((s) => !onSyllabus.has(s.id)));
      })
      .catch(() => { if (active) setAvailableSubjects([]); });
    return () => { active = false; };
  }, [mayManage, syllabus]);

  const toggleArchive = async () => {
    setTogglingArchive(true);
    try {
      const updated = course.archived ? await restoreCourse(courseId) : await archiveCourse(courseId);
      setCourse(updated);
    } catch (e) {
      setBanner({ variant: 'error', title: 'Could not change status', message: describeError(e).message });
    } finally {
      setTogglingArchive(false);
    }
  };

  const addSubject = async () => {
    if (!addSubjectId) return;
    setAdding(true);
    setBanner(null);
    try {
      await attachSubjectToCourse(courseId, { subjectId: addSubjectId });
      setAddSubjectId('');
      await load();
    } catch (e) {
      setBanner({ variant: 'error', title: 'Could not add subject', message: describeError(e).message });
    } finally {
      setAdding(false);
    }
  };

  const move = async (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= syllabus.length) return;
    const reordered = [...syllabus];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
    setBusyLinkId(syllabus[index].id);
    setBanner(null);
    try {
      const result = await reorderCourseSubjects(courseId, reordered.map((l) => l.subjectId));
      setSyllabus(result.subjects);
    } catch (e) {
      setBanner({ variant: 'error', title: 'Could not reorder', message: describeError(e).message });
    } finally {
      setBusyLinkId(null);
    }
  };

  const detach = async (link) => {
    setBusyLinkId(link.id);
    setBanner(null);
    try {
      await detachSubjectFromCourse(courseId, link.id);
      await load();
    } catch (e) {
      setBanner({ variant: 'error', title: 'Could not remove subject', message: describeError(e).message });
    } finally {
      setBusyLinkId(null);
    }
  };

  if (state === 'loading') {
    return (
      <DashboardLayout>
        <div className="mx-auto max-w-3xl space-y-3" aria-busy="true" aria-label="Loading course">
          <Skeleton className="h-10 w-1/2 rounded-lg" />
          <Skeleton className="h-40 w-full rounded-xl" />
        </div>
      </DashboardLayout>
    );
  }

  if (state === 'error') {
    return (
      <DashboardLayout>
        <div className="mx-auto max-w-3xl">
          <Alert variant="error" title="Could not load this course">
            <p>{error?.message}</p>
            <Button size="sm" variant="secondary" className="mt-2" onClick={load}>Try again</Button>
          </Alert>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-3xl">
        <PageTitle
          subtitle={course.courseCode}
          actions={mayManage && (
            <div className="flex gap-2">
              {!course.archived && <Link to={`/dashboard/courses/${courseId}/edit`}><Button variant="secondary">Edit</Button></Link>}
              <Button variant={course.archived ? 'success' : 'danger'} disabled={togglingArchive} onClick={toggleArchive}>
                {togglingArchive ? 'Please wait…' : course.archived ? 'Restore' : 'Archive'}
              </Button>
            </div>
          )}
        >
          {course.name}
        </PageTitle>

        {banner && (
          <Alert variant={banner.variant} title={banner.title} className="mb-4" onClose={() => setBanner(null)}>
            {banner.message}
          </Alert>
        )}

        <Card className="p-5 mb-6">
          <div className="flex flex-wrap items-center gap-3 mb-3">
            <StatusBadge status={course.status} />
            {course.level && <span className="text-sm capitalize text-slate-600">{course.level}</span>}
            {course.duration && <span className="text-sm text-slate-600">· {course.duration}</span>}
          </div>
          <p className="text-sm text-slate-700 whitespace-pre-wrap">{course.description || 'No description yet.'}</p>
        </Card>

        <Card className="p-5">
          <h2 className="text-sm font-semibold text-slate-900 uppercase tracking-wide mb-4">Syllabus</h2>

          {syllabus.length === 0 && (
            <EmptyState title="No subjects yet" description={mayManage ? 'Add a subject to build this course\'s syllabus.' : 'This course has no subjects yet.'} />
          )}

          {syllabus.length > 0 && (
            <ol className="space-y-2 mb-4">
              {syllabus.map((link, i) => (
                <li key={link.id} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3">
                  <span className="w-6 shrink-0 text-center text-sm font-medium text-slate-500">{link.order}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-slate-900">{link.subject?.name || 'Unknown subject'}</p>
                    <p className="text-xs text-slate-500 font-mono">{link.subject?.subjectCode}</p>
                  </div>
                  {mayManage && !course.archived && (
                    <div className="flex items-center gap-1 shrink-0">
                      <Button size="sm" variant="ghost" aria-label={`Move ${link.subject?.name} up`} disabled={i === 0 || busyLinkId === link.id} onClick={() => move(i, -1)}>↑</Button>
                      <Button size="sm" variant="ghost" aria-label={`Move ${link.subject?.name} down`} disabled={i === syllabus.length - 1 || busyLinkId === link.id} onClick={() => move(i, 1)}>↓</Button>
                      <Button size="sm" variant="secondary" disabled={busyLinkId === link.id} onClick={() => detach(link)}>Remove</Button>
                    </div>
                  )}
                </li>
              ))}
            </ol>
          )}

          {mayManage && !course.archived && (
            <form onSubmit={(e) => { e.preventDefault(); addSubject(); }} className="flex flex-wrap items-end gap-3 border-t border-slate-100 pt-4">
              <div className="min-w-[14rem] flex-1">
                <Select
                  label="Add a subject"
                  value={addSubjectId}
                  onChange={(e) => setAddSubjectId(e.target.value)}
                  disabled={availableSubjects.length === 0}
                >
                  <option value="">{availableSubjects.length === 0 ? 'No more subjects to add' : 'Choose a subject'}</option>
                  {availableSubjects.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.subjectCode})</option>)}
                </Select>
              </div>
              <Button type="submit" disabled={!addSubjectId || adding}>{adding ? 'Adding…' : 'Add'}</Button>
              <Link to="/dashboard/subjects/new" className="text-sm text-primary-700 underline underline-offset-2 hover:no-underline">
                New subject
              </Link>
            </form>
          )}
        </Card>

        <p className="mt-4">
          <Button variant="ghost" onClick={() => navigate('/dashboard/courses')}>← Back to courses</Button>
        </p>
      </div>
    </DashboardLayout>
  );
};

export default CourseDetailPage;
