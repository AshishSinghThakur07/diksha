// client/src/components/questionBank/QuestionBankFilters.jsx
// Multi-facet Search & Filter Toolbar for Question Bank Management (Module 26).

import { RotateCcw } from 'lucide-react';
import { Button, Card } from '../ui';
import { Input, SearchInput, Select } from '../forms';
import {
  DIFFICULTY_LEVELS,
  DIFFICULTY_META,
  QUESTION_STATUSES,
  QUESTION_STATUS_META,
  QUESTION_TYPES,
  QUESTION_TYPE_META,
} from '../../utils/questionBankPresentation';

export const QuestionBankFilters = ({
  searchText,
  onSearchChange,
  filters,
  onFilterChange,
  onReset,
  meta = {},
}) => {
  return (
    <Card className="min-w-0 space-y-4 p-4 sm:p-5">
      <div className="flex flex-col md:flex-row gap-3">
        <div className="flex-1">
          <SearchInput
            placeholder="Search stems, topics, chapters, learning outcomes, or tags..."
            value={searchText}
            onChange={(e) => onSearchChange(e.target.value)}
            onClear={() => onSearchChange('')}
          />
        </div>
        <Button type="button" variant="secondary" size="sm" onClick={onReset} className="self-start md:self-auto">
          <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
          Reset Filters
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-3">
        <Select label="Subject" placeholder="" value={filters.subjectId || ''} onChange={(e) => onFilterChange('subjectId', e.target.value)}>
          <option value="">All Subjects</option>
          {(meta.subjects || []).map((s) => (
            <option key={s._id} value={s._id}>{s.name}</option>
          ))}
        </Select>

        <Select label="Course" placeholder="" value={filters.courseId || ''} onChange={(e) => onFilterChange('courseId', e.target.value)}>
          <option value="">All Courses</option>
          {(meta.courses || []).map((c) => (
            <option key={c._id} value={c._id}>{c.name}</option>
          ))}
        </Select>

        <Select label="Question Type" placeholder="" value={filters.questionType || ''} onChange={(e) => onFilterChange('questionType', e.target.value)}>
          <option value="">All Types</option>
          {QUESTION_TYPES.map((t) => (
            <option key={t} value={t}>{QUESTION_TYPE_META[t]?.label || t}</option>
          ))}
        </Select>

        <Select label="Difficulty" placeholder="" value={filters.difficulty || ''} onChange={(e) => onFilterChange('difficulty', e.target.value)}>
          <option value="">All Levels</option>
          {DIFFICULTY_LEVELS.map((d) => (
            <option key={d} value={d}>{DIFFICULTY_META[d]?.label || d}</option>
          ))}
        </Select>

        <Select label="Status" placeholder="" value={filters.status || ''} onChange={(e) => onFilterChange('status', e.target.value)}>
          <option value="">All Statuses</option>
          {QUESTION_STATUSES.map((st) => (
            <option key={st} value={st}>{QUESTION_STATUS_META[st]?.label || st}</option>
          ))}
        </Select>

        <Input
          label="Filter by Tag"
          placeholder="e.g. physics"
          value={filters.tag || ''}
          onChange={(e) => onFilterChange('tag', e.target.value)}
        />
      </div>
    </Card>
  );
};
