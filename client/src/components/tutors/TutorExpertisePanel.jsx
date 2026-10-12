// client/src/components/tutors/TutorExpertisePanel.jsx
// Subject-expertise foundation (docs/modules/module-11/DATA_MODEL.md §6): a small, flat list of subject names on the tutor record — no course
// or curriculum catalog exists yet, so this is intentionally a simple tag editor, not a picker over a controlled vocabulary.

import React, { useState } from 'react';
import { Button, Card } from '../ui';
import { Input } from '../forms';
import { Alert, useToast } from '../feedback';
import { Badge, EmptyState } from '../data-display';
import { updateTutorExpertise, describeError } from '../../services/tutorService';

const MAX_SUBJECTS = 20;

export const TutorExpertisePanel = ({ tutor, onChanged }) => {
  const toast = useToast();
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const subjects = tutor.expertiseSubjects || [];
  const canEdit = tutor.permissions.update && !tutor.archived;

  const save = async (next) => {
    setBusy(true);
    setError(null);
    try {
      const updated = await updateTutorExpertise(tutor.id, next);
      onChanged(updated);
    } catch (e) {
      setError(describeError(e).message);
    } finally {
      setBusy(false);
    }
  };

  const add = async () => {
    const value = draft.trim();
    if (!value) return;
    if (subjects.some((s) => s.toLowerCase() === value.toLowerCase())) { setDraft(''); return; }
    if (subjects.length >= MAX_SUBJECTS) { setError(`A tutor can have at most ${MAX_SUBJECTS} subjects of expertise.`); return; }
    await save([...subjects, value]);
    setDraft('');
  };

  const remove = async (subject) => {
    await save(subjects.filter((s) => s !== subject));
    toast.success(`Removed ${subject}.`);
  };

  return (
    <Card>
      <Card.Header><h2 className="text-sm font-semibold text-slate-900">Subject expertise</h2></Card.Header>
      <Card.Body className="space-y-3">
        {error && <Alert variant="error" message={error} onClose={() => setError(null)} />}

        {subjects.length === 0 ? (
          <EmptyState headingLevel={3} title="No subjects listed" description="Add the subjects this tutor is experienced in." />
        ) : (
          <ul className="flex flex-wrap gap-2" aria-label="Subjects of expertise">
            {subjects.map((s) => (
              <li key={s}>
                <Badge className="pr-1">
                  {s}
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => remove(s)}
                      disabled={busy}
                      aria-label={`Remove ${s}`}
                      className="ml-1 rounded-full px-1 hover:bg-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                    >
                      ×
                    </button>
                  )}
                </Badge>
              </li>
            ))}
          </ul>
        )}

        {canEdit && (
          <form onSubmit={(e) => { e.preventDefault(); add(); }} className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1">
              <Input aria-label="Add a subject" placeholder="e.g. Organic Chemistry" maxLength={60} value={draft} onChange={(e) => setDraft(e.target.value)} />
            </div>
            <Button type="submit" variant="secondary" disabled={!draft.trim() || busy} isLoading={busy} className="sm:w-auto">Add</Button>
          </form>
        )}
      </Card.Body>
    </Card>
  );
};

export default TutorExpertisePanel;
