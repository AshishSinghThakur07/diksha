// client/src/pages/courses/CourseFormPage.jsx
// /dashboard/courses/new and /dashboard/courses/:courseId/edit.

import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Button, Card, PageTitle } from '../../components/ui';
import { Input, Textarea, Select } from '../../components/forms';
import { Alert } from '../../components/feedback';
import { createCourse, getCourse, updateCourse, describeError } from '../../services/courseService';

const LEVELS = ['', 'beginner', 'intermediate', 'advanced', 'foundation', 'other'];
const EMPTY = { name: '', courseCode: '', description: '', level: '', duration: '' };

export const CourseFormPage = () => {
  const { courseId } = useParams();
  const isEdit = Boolean(courseId);
  const navigate = useNavigate();

  const [values, setValues] = useState(EMPTY);
  const [loadState, setLoadState] = useState(isEdit ? 'loading' : 'ready');
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    if (!isEdit) return;
    let active = true;
    getCourse(courseId)
      .then((c) => {
        if (!active) return;
        setValues({ name: c.name, courseCode: c.courseCode, description: c.description || '', level: c.level || '', duration: c.duration || '' });
        setLoadState('ready');
      })
      .catch((e) => {
        if (!active) return;
        setLoadState('error');
        setBanner({ variant: 'error', title: 'Could not load course', message: describeError(e).message });
      });
    return () => { active = false; };
  }, [isEdit, courseId]);

  const set = (key) => (e) => setValues((v) => ({ ...v, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setBanner(null);
    setFieldErrors({});
    try {
      if (isEdit) {
        await updateCourse(courseId, { name: values.name, description: values.description, level: values.level || null, duration: values.duration });
        navigate(`/dashboard/courses/${courseId}`);
      } else {
        const created = await createCourse({
          name: values.name, courseCode: values.courseCode, description: values.description,
          level: values.level || undefined, duration: values.duration,
        });
        navigate(`/dashboard/courses/${created.id}`);
      }
    } catch (err) {
      const d = describeError(err);
      setFieldErrors(d.fieldErrors);
      setBanner({ variant: 'error', title: d.kind === 'conflict' ? 'That code is already in use' : 'Could not save', message: d.message });
    } finally {
      setSaving(false);
    }
  };

  if (loadState === 'loading') {
    return (
      <DashboardLayout>
        <div className="mx-auto max-w-2xl" aria-busy="true" aria-label="Loading course">
          <div className="h-56 animate-pulse rounded-xl bg-slate-100" />
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-2xl">
        <PageTitle subtitle={isEdit ? 'Edit this course.' : 'Add a course to your catalog.'}>
          {isEdit ? 'Edit course' : 'New course'}
        </PageTitle>

        {banner && (
          <Alert variant={banner.variant} title={banner.title} className="mb-4">
            {banner.message}
          </Alert>
        )}

        <Card className="p-5">
          <form onSubmit={submit} className="space-y-4" noValidate>
            <Input label="Course name" required value={values.name} onChange={set('name')} error={fieldErrors.name} maxLength={200} />
            <Input
              label="Course code" required value={values.courseCode} onChange={set('courseCode')}
              error={fieldErrors.courseCode} maxLength={20} disabled={isEdit}
              helperText={isEdit ? 'The code cannot be changed after creation.' : 'Letters and digits, e.g. JEE01, NEET-FDN.'}
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Select label="Level" value={values.level} onChange={set('level')} error={fieldErrors.level}>
                {LEVELS.map((l) => <option key={l} value={l}>{l ? l[0].toUpperCase() + l.slice(1) : 'Not set'}</option>)}
              </Select>
              <Input label="Duration" placeholder="e.g. 6 months" value={values.duration} onChange={set('duration')} error={fieldErrors.duration} maxLength={50} />
            </div>
            <Textarea label="Description" value={values.description} onChange={set('description')} error={fieldErrors.description} maxLength={2000} rows={4} />

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button type="submit" disabled={saving}>{saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create course'}</Button>
              <Link to={isEdit ? `/dashboard/courses/${courseId}` : '/dashboard/courses'}>
                <Button type="button" variant="secondary" disabled={saving}>Cancel</Button>
              </Link>
            </div>
          </form>
        </Card>
      </div>
    </DashboardLayout>
  );
};

export default CourseFormPage;
