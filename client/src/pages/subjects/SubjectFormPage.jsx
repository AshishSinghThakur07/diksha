// client/src/pages/subjects/SubjectFormPage.jsx
// /dashboard/subjects/new and /dashboard/subjects/:subjectId/edit — one page, two modes.
// Real API integration: create/update/archive/restore all hit the server; there is no dead button —
// every action that is rendered actually does something, and every state (loading/saving/error) is explicit.

import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Button, Card, PageTitle } from '../../components/ui';
import { Input, Textarea } from '../../components/forms';
import { Alert } from '../../components/feedback';
import {
  createSubject, getSubject, updateSubject, archiveSubject, restoreSubject, describeError,
} from '../../services/subjectService';

const EMPTY = { name: '', subjectCode: '', description: '' };

export const SubjectFormPage = () => {
  const { subjectId } = useParams();
  const isEdit = Boolean(subjectId);
  const navigate = useNavigate();

  const [values, setValues] = useState(EMPTY);
  const [subject, setSubject] = useState(null);
  const [loadState, setLoadState] = useState(isEdit ? 'loading' : 'ready');
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState(null); // { variant, title, message }
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    if (!isEdit) return;
    let active = true;
    getSubject(subjectId)
      .then((s) => {
        if (!active) return;
        setSubject(s);
        setValues({ name: s.name, subjectCode: s.subjectCode, description: s.description || '' });
        setLoadState('ready');
      })
      .catch((e) => {
        if (!active) return;
        setLoadState('error');
        setBanner({ variant: 'error', title: 'Could not load subject', message: describeError(e).message });
      });
    return () => { active = false; };
  }, [isEdit, subjectId]);

  const set = (key) => (e) => setValues((v) => ({ ...v, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setBanner(null);
    setFieldErrors({});
    try {
      if (isEdit) {
        await updateSubject(subjectId, { name: values.name, description: values.description });
      } else {
        await createSubject({ name: values.name, subjectCode: values.subjectCode, description: values.description });
      }
      navigate('/dashboard/subjects');
    } catch (err) {
      const d = describeError(err);
      setFieldErrors(d.fieldErrors);
      setBanner({ variant: 'error', title: d.kind === 'conflict' ? 'That code is already in use' : 'Could not save', message: d.message });
    } finally {
      setSaving(false);
    }
  };

  const toggleArchive = async () => {
    setSaving(true);
    try {
      const updated = subject.archived ? await restoreSubject(subjectId) : await archiveSubject(subjectId);
      setSubject(updated);
    } catch (err) {
      setBanner({ variant: 'error', title: 'Could not change status', message: describeError(err).message });
    } finally {
      setSaving(false);
    }
  };

  if (loadState === 'loading') {
    return (
      <DashboardLayout>
        <div className="mx-auto max-w-2xl" aria-busy="true" aria-label="Loading subject">
          <div className="h-40 animate-pulse rounded-xl bg-slate-100" />
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-2xl">
        <PageTitle subtitle={isEdit ? 'Edit this subject.' : 'Add a subject to your catalog.'}>
          {isEdit ? 'Edit subject' : 'New subject'}
        </PageTitle>

        {banner && (
          <Alert variant={banner.variant} title={banner.title} className="mb-4">
            {banner.message}
          </Alert>
        )}

        <Card className="p-5">
          <form onSubmit={submit} className="space-y-4" noValidate>
            <Input
              label="Subject name" required value={values.name} onChange={set('name')}
              error={fieldErrors.name} maxLength={200}
            />
            <Input
              label="Subject code" required value={values.subjectCode} onChange={set('subjectCode')}
              error={fieldErrors.subjectCode} maxLength={20}
              disabled={isEdit}
              helperText={isEdit ? 'The code cannot be changed after creation.' : 'Letters and digits, e.g. PHY, MATH-ALG.'}
            />
            <Textarea
              label="Description" value={values.description} onChange={set('description')}
              error={fieldErrors.description} maxLength={2000} rows={4}
            />

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button type="submit" disabled={saving}>{saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create subject'}</Button>
              <Link to="/dashboard/subjects"><Button type="button" variant="secondary" disabled={saving}>Cancel</Button></Link>
              {isEdit && subject && (
                <Button type="button" variant="danger" className="ml-auto" disabled={saving} onClick={toggleArchive}>
                  {subject.archived ? 'Restore subject' : 'Archive subject'}
                </Button>
              )}
            </div>
          </form>
        </Card>
      </div>
    </DashboardLayout>
  );
};

export default SubjectFormPage;
