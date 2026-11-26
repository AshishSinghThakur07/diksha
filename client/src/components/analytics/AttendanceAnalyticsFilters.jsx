// client/src/components/analytics/AttendanceAnalyticsFilters.jsx
import React from 'react';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { Button, Card } from '../ui';
import { Input, Select } from '../forms';

export const AttendanceAnalyticsFilters = ({
  filters,
  onChange,
  onReset,
  onRefresh,
  loading = false,
  academicSessions = [],
  batches = [],
  subjects = [],
  tutors = [],
  branches = [],
  showStaffFilters = true,
  showThreshold = true,
}) => {
  const updateField = (key, value) => onChange({ ...filters, [key]: value });

  return (
    <Card className="print:hidden">
      <Card.Body className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {academicSessions.length > 0 && (
            <Select
              label="Academic Session"
              value={filters.academicSessionId || ''}
              onChange={(e) => updateField('academicSessionId', e.target.value)}
              options={[
                { value: '', label: 'All Sessions' },
                ...academicSessions.map((s) => ({ value: s.id, label: `${s.name} (${s.sessionCode})` })),
              ]}
            />
          )}

          {showStaffFilters && branches.length > 1 && (
            <Select
              label="Branch"
              value={filters.branchId || ''}
              onChange={(e) => updateField('branchId', e.target.value)}
              options={[
                { value: '', label: 'All Accessible Branches' },
                ...branches.map((b) => ({ value: b.id, label: `${b.name} (${b.code})` })),
              ]}
            />
          )}

          {batches.length > 0 && (
            <Select
              label="Batch"
              value={filters.batchId || ''}
              onChange={(e) => updateField('batchId', e.target.value)}
              options={[
                { value: '', label: 'All Accessible Batches' },
                ...batches.map((b) => ({ value: b.id, label: `${b.name} (${b.batchCode})` })),
              ]}
            />
          )}

          {showStaffFilters && subjects.length > 0 && (
            <Select
              label="Subject"
              value={filters.subjectId || ''}
              onChange={(e) => updateField('subjectId', e.target.value)}
              options={[
                { value: '', label: 'All Subjects' },
                ...subjects.map((s) => ({ value: s.id, label: `${s.name} (${s.subjectCode})` })),
              ]}
            />
          )}

          {showStaffFilters && tutors.length > 0 && (
            <Select
              label="Teacher"
              value={filters.teacherId || ''}
              onChange={(e) => updateField('teacherId', e.target.value)}
              options={[
                { value: '', label: 'All Teachers' },
                ...tutors.map((t) => ({ value: t.id, label: t.fullName || t.name })),
              ]}
            />
          )}

          <Input
            label="Month"
            type="month"
            value={filters.month || ''}
            onChange={(e) => onChange({ ...filters, month: e.target.value, startDate: '', endDate: '', date: '' })}
          />
          <Input
            label="Start Date"
            type="date"
            value={filters.startDate || ''}
            onChange={(e) => onChange({ ...filters, startDate: e.target.value, month: '', date: '' })}
          />
          <Input
            label="End Date"
            type="date"
            value={filters.endDate || ''}
            onChange={(e) => onChange({ ...filters, endDate: e.target.value, month: '', date: '' })}
          />
          {showThreshold && (
            <Input
              label="Threshold (%)"
              type="number"
              min={1}
              max={100}
              value={filters.lowAttendanceThreshold ?? 75}
              onChange={(e) => updateField('lowAttendanceThreshold', e.target.value)}
            />
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" size="sm" onClick={onReset} disabled={loading}>
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
            Reset Filters
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={onRefresh} disabled={loading}>
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Updating…' : 'Apply & Refresh'}
          </Button>
        </div>
      </Card.Body>
    </Card>
  );
};

export default AttendanceAnalyticsFilters;
