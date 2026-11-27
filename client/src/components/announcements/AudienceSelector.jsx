// client/src/components/announcements/AudienceSelector.jsx
import React from 'react';
import { Select } from '../forms';

const ROLE_OPTIONS_ADMIN = [
  { value: 'STUDENT', label: 'Students' },
  { value: 'PARENT', label: 'Parents' },
  { value: 'TUTOR', label: 'Teachers' },
  { value: 'BRANCH_ADMIN', label: 'Branch Admins' },
  { value: 'INSTITUTE_ADMIN', label: 'Institute Owners' },
];

const ROLE_OPTIONS_TEACHER = [
  { value: 'STUDENT', label: 'Students' },
  { value: 'PARENT', label: 'Parents' },
];

export const AudienceSelector = ({
  form,
  onChange,
  isTeacher = false,
  meta = {},
  fieldErrors = {},
}) => {
  const branches = meta.branches || [];
  const batches = meta.batches || [];
  const sessions = meta.academicSessions || [];
  const recipients = meta.recipients || [];

  const audienceOptions = [
    ...(!isTeacher ? [{ value: 'institute', label: 'Entire Institute / Branch' }] : []),
    { value: 'batches', label: 'Specific Batches' },
    { value: 'roles', label: 'Target Roles' },
    { value: 'academic_session', label: 'Academic Session' },
    { value: 'individual', label: 'Specific Individuals' },
  ];

  const roleChoices = isTeacher ? ROLE_OPTIONS_TEACHER : ROLE_OPTIONS_ADMIN;

  const toggleInArray = (field, id) => {
    const cur = new Set(form[field] || []);
    if (cur.has(id)) cur.delete(id);
    else cur.add(id);
    onChange({ ...form, [field]: [...cur] });
  };

  return (
    <div className="space-y-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Select
          label="Target Audience Scope"
          value={form.audienceType}
          onChange={(e) => onChange({ ...form, audienceType: e.target.value })}
          options={audienceOptions}
          error={fieldErrors.audienceType}
        />

        {branches.length > 0 && (
          <Select
            label="Branch Scope (Optional)"
            value={form.branchId || ''}
            onChange={(e) => onChange({ ...form, branchId: e.target.value || null })}
            options={[
              { value: '', label: 'All Accessible Branches' },
              ...branches.map((b) => ({ value: b.id, label: `${b.name} (${b.code})` })),
            ]}
          />
        )}
      </div>

      {form.audienceType === 'roles' && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-slate-700">Select Target Roles</p>
          <div className="flex flex-wrap gap-2">
            {roleChoices.map((rc) => {
              const selected = (form.targetRoles || []).includes(rc.value);
              return (
                <button
                  key={rc.value}
                  type="button"
                  onClick={() => toggleInArray('targetRoles', rc.value)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                    selected ? 'border-primary-600 bg-primary-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {rc.label}
                </button>
              );
            })}
          </div>
          {fieldErrors.targetRoles && <p className="text-xs text-rose-600">{fieldErrors.targetRoles}</p>}
        </div>
      )}

      {form.audienceType === 'batches' && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-slate-700">Select Target Batches ({(form.targetBatchIds || []).length} selected)</p>
          {batches.length === 0 ? (
            <p className="text-xs text-slate-500">No batches available inside your scope.</p>
          ) : (
            <div className="grid max-h-44 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
              {batches.map((b) => {
                const selected = (form.targetBatchIds || []).includes(b.id);
                return (
                  <label
                    key={b.id}
                    className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-xs ${
                      selected ? 'border-primary-400 bg-primary-50 text-primary-900' : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => toggleInArray('targetBatchIds', b.id)}
                      className="rounded border-slate-300 text-primary-600 focus:ring-primary-500"
                    />
                    <span className="truncate font-medium">{b.name} ({b.batchCode})</span>
                  </label>
                );
              })}
            </div>
          )}
          {fieldErrors.targetBatchIds && <p className="text-xs text-rose-600">{fieldErrors.targetBatchIds}</p>}
        </div>
      )}

      {form.audienceType === 'academic_session' && (
        <Select
          label="Academic Session"
          value={form.academicSessionId || ''}
          onChange={(e) => onChange({ ...form, academicSessionId: e.target.value || null })}
          options={[
            { value: '', label: 'Select academic session…' },
            ...sessions.map((s) => ({ value: s.id, label: `${s.name} (${s.sessionCode})` })),
          ]}
          error={fieldErrors.academicSessionId}
        />
      )}

      {form.audienceType === 'individual' && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-slate-700">Select Recipients ({(form.targetUserIds || []).length} selected)</p>
          {recipients.length === 0 ? (
            <p className="text-xs text-slate-500">No direct recipients available in catalog.</p>
          ) : (
            <div className="grid max-h-44 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
              {recipients.map((u) => {
                const selected = (form.targetUserIds || []).includes(u.id);
                return (
                  <label
                    key={u.id}
                    className={`flex cursor-pointer items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs ${
                      selected ? 'border-primary-400 bg-primary-50 text-primary-900' : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => toggleInArray('targetUserIds', u.id)}
                        className="rounded border-slate-300 text-primary-600 focus:ring-primary-500"
                      />
                      <span className="truncate font-medium">{u.fullName}</span>
                    </span>
                    <span className="shrink-0 text-[10px] uppercase text-slate-500">{String(u.role || '').replace(/_/g, ' ')}</span>
                  </label>
                );
              })}
            </div>
          )}
          {fieldErrors.targetUserIds && <p className="text-xs text-rose-600">{fieldErrors.targetUserIds}</p>}
        </div>
      )}
    </div>
  );
};

export default AudienceSelector;
