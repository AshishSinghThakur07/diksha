// client/src/components/studyMaterials/StudyMaterialFilters.jsx
import React from 'react';
import { Input, Select } from '../forms';
import { Button } from '../ui';
import { DIFFICULTY_LABELS, MATERIAL_TYPE_LABELS } from '../../utils/studyMaterialPresentation';

export const StudyMaterialFilters = ({
  filters,
  onChange,
  onReset,
  meta = {},
  showStatusFilter = false,
}) => {
  const categories = meta.categories || [];
  const subjects = meta.subjects || [];
  const courses = meta.courses || [];
  const batches = meta.batches || [];

  const update = (key, value) => onChange({ ...filters, [key]: value, page: 1 });

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Input
          label="Search materials"
          placeholder="Title, chapter, topic, tags..."
          value={filters.search || ''}
          onChange={(e) => update('search', e.target.value)}
        />
        <Select
          label="Subject"
          value={filters.subjectId || ''}
          onChange={(e) => update('subjectId', e.target.value)}
          options={[
            { value: '', label: 'All subjects' },
            ...subjects.map((s) => ({ value: s._id, label: s.name })),
          ]}
        />
        <Select
          label="Course"
          value={filters.courseId || ''}
          onChange={(e) => update('courseId', e.target.value)}
          options={[
            { value: '', label: 'All courses' },
            ...courses.map((c) => ({ value: c._id, label: c.name })),
          ]}
        />
        <Select
          label="Category"
          value={filters.category || ''}
          onChange={(e) => update('category', e.target.value)}
          options={[
            { value: '', label: 'All categories' },
            ...categories.map((cat) => ({ value: cat, label: cat })),
          ]}
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end">
        <Select
          label="Resource Type"
          value={filters.materialType || ''}
          onChange={(e) => update('materialType', e.target.value)}
          options={[
            { value: '', label: 'All types' },
            ...Object.entries(MATERIAL_TYPE_LABELS).map(([value, label]) => ({ value, label })),
          ]}
        />
        <Select
          label="Difficulty"
          value={filters.difficultyLevel || ''}
          onChange={(e) => update('difficultyLevel', e.target.value)}
          options={[
            { value: '', label: 'All levels' },
            ...Object.entries(DIFFICULTY_LABELS).map(([value, label]) => ({ value, label })),
          ]}
        />
        {batches.length > 0 && (
          <Select
            label="Batch"
            value={filters.batchId || ''}
            onChange={(e) => update('batchId', e.target.value)}
            options={[
              { value: '', label: 'All batches' },
              ...batches.map((b) => ({ value: b._id, label: b.name })),
            ]}
          />
        )}
        {showStatusFilter && (
          <Select
            label="Status"
            value={filters.status || ''}
            onChange={(e) => update('status', e.target.value)}
            options={[
              { value: '', label: 'All active statuses' },
              { value: 'published', label: 'Published' },
              { value: 'draft', label: 'Draft' },
              { value: 'scheduled', label: 'Scheduled' },
              { value: 'archived', label: 'Archived' },
            ]}
          />
        )}
        <Select
          label="Sort by"
          value={`${filters.sortBy || 'publishedAt'}:${filters.sortOrder || 'desc'}`}
          onChange={(e) => {
            const [sortBy, sortOrder] = e.target.value.split(':');
            onChange({ ...filters, sortBy, sortOrder, page: 1 });
          }}
          options={[
            { value: 'publishedAt:desc', label: 'Newest published' },
            { value: 'createdAt:desc', label: 'Recently created' },
            { value: 'chapterNumber:asc', label: 'Chapter order' },
            { value: 'title:asc', label: 'Title (A–Z)' },
          ]}
        />
        <div className="flex justify-end">
          <Button type="button" variant="secondary" size="sm" onClick={onReset}>
            Reset filters
          </Button>
        </div>
      </div>
    </div>
  );
};

export default StudyMaterialFilters;
