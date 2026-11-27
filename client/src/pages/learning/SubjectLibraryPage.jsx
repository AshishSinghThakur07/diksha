// client/src/pages/learning/SubjectLibraryPage.jsx
// /dashboard/learn/subjects and /dashboard/learn/subjects/:subjectId — Subject & Chapter Browser (Module 23).

import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, FolderOpen } from 'lucide-react';
import { DashboardLayout } from '../../layouts';
import { Button, Card, PageTitle } from '../../components/ui';
import { Input, Select } from '../../components/forms';
import { EmptyState, Skeleton } from '../../components/data-display';
import { Alert, useToast } from '../../components/feedback';
import { ChapterNavigator, LearningBreadcrumbs } from '../../components/learning/ChapterNavigator';
import { LearningMaterialCard } from '../../components/learning/LearningMaterialCard';
import {
  describeError,
  downloadStudyMaterialResource,
  getMyStudyLibrary,
  getStudyMaterialMeta,
  getSubjectsSummary,
  listBookmarks,
} from '../../services/studyMaterialService';

export const SubjectLibraryPage = () => {
  const { subjectId = '' } = useParams();
  const navigate = useNavigate();
  const { addToast } = useToast();

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [chapterTitle, setChapterTitle] = useState('');
  const [sortBy, setSortBy] = useState('chapterNumber:asc');
  const [onlyBookmarked, setOnlyBookmarked] = useState(false);
  const [page, setPage] = useState(1);

  const summaryQuery = useQuery({
    queryKey: ['learning-subjects-summary'],
    queryFn: getSubjectsSummary,
    staleTime: 60 * 1000,
  });

  const metaQuery = useQuery({
    queryKey: ['learning-meta'],
    queryFn: getStudyMaterialMeta,
    staleTime: 5 * 60 * 1000,
  });

  const [sortField, sortOrder] = sortBy.split(':');

  const materialsQuery = useQuery({
    queryKey: ['learning-library', { subjectId, search, category, chapterTitle, sortField, sortOrder, onlyBookmarked, page }],
    queryFn: () => {
      if (onlyBookmarked) {
        return listBookmarks({ subjectId: subjectId || undefined, category: category || undefined, search: search || undefined, page, limit: 12 });
      }
      return getMyStudyLibrary({
        subjectId: subjectId || undefined,
        category: category || undefined,
        chapterTitle: chapterTitle || undefined,
        search: search || undefined,
        sortBy: sortField,
        sortOrder,
        page,
        limit: 12,
      });
    },
  });

  const subjects = useMemo(() => summaryQuery.data?.subjects || [], [summaryQuery.data]);
  const activeSubject = useMemo(
    () => subjects.find((s) => s.subjectId === subjectId) || null,
    [subjects, subjectId]
  );

  const materials = onlyBookmarked
    ? materialsQuery.data?.bookmarks || []
    : materialsQuery.data?.materials || [];
  const pagination = materialsQuery.data?.pagination || { page: 1, pages: 1, total: 0 };

  const handleDownload = async (material) => {
    try {
      await downloadStudyMaterialResource(material);
    } catch (err) {
      addToast(describeError(err).message, 'error');
    }
  };

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-7xl space-y-6">
        <LearningBreadcrumbs subject={activeSubject} chapterLabel={chapterTitle} />

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-100 text-primary-600">
              <FolderOpen className="h-5 w-5" />
            </div>
            <div>
              <PageTitle>{activeSubject ? activeSubject.name : 'Subject Material Library'}</PageTitle>
              <p className="text-sm text-slate-500">
                {activeSubject
                  ? `${activeSubject.materialCount} material(s) across ${activeSubject.chapterCount} chapter(s).`
                  : 'Browse available study resources organized by subject and chapter.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {subjectId && (
              <Link to="/dashboard/learn/subjects">
                <Button type="button" variant="secondary">All Subjects</Button>
              </Link>
            )}
            <Link to="/dashboard/learn/offline">
              <Button type="button" variant="secondary">Offline Library</Button>
            </Link>
          </div>
        </div>

        {/* Subject Cards Bar */}
        {!subjectId && subjects.length > 0 && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {subjects.map((subj) => (
              <button
                key={subj.subjectId}
                type="button"
                onClick={() => {
                  setChapterTitle('');
                  setPage(1);
                  navigate(`/dashboard/learn/subjects/${subj.subjectId}`);
                }}
                className="text-left"
              >
                <Card className="h-full transition-shadow hover:shadow-md hover:border-primary-300">
                  <Card.Body className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                        <BookOpen className="h-4 w-4 text-primary-600" />
                        {subj.name}
                      </span>
                      <span className="rounded-full bg-primary-50 px-2 py-0.5 text-xs font-semibold text-primary-700">
                        {subj.materialCount}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {subj.chapterCount} chapter{subj.chapterCount === 1 ? '' : 's'}
                    </p>
                  </Card.Body>
                </Card>
              </button>
            ))}
          </div>
        )}

        {/* Chapter Navigator */}
        {activeSubject && (
          <ChapterNavigator
            chapters={activeSubject.chapters}
            selectedChapter={chapterTitle}
            onSelectChapter={(ch) => {
              setChapterTitle(ch);
              setPage(1);
            }}
          />
        )}

        {/* Search, Category, Sort & Bookmark Filters */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end">
          <Input
            label="Search library"
            placeholder="Title, chapter, topic..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <Select
            label="Category"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'All categories' },
              ...(metaQuery.data?.categories || []).map((c) => ({ value: c, label: c })),
            ]}
          />
          <Select
            label="Sort by"
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value);
              setPage(1);
            }}
            options={[
              { value: 'chapterNumber:asc', label: 'Chapter order' },
              { value: 'publishedAt:desc', label: 'Newest first' },
              { value: 'title:asc', label: 'Title (A–Z)' },
            ]}
          />
          <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyBookmarked}
              onChange={(e) => {
                setOnlyBookmarked(e.target.checked);
                setPage(1);
              }}
              className="rounded border-slate-300"
            />
            Bookmarked only
          </label>
          <div className="flex justify-end">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setSearch('');
                setCategory('');
                setChapterTitle('');
                setOnlyBookmarked(false);
                setPage(1);
              }}
            >
              Reset
            </Button>
          </div>
        </div>

        {materialsQuery.error && (
          <Alert variant="error" title="Could not load materials">
            <p>{describeError(materialsQuery.error).message}</p>
            <Button type="button" size="sm" variant="secondary" className="mt-2" onClick={() => materialsQuery.refetch()}>
              Retry
            </Button>
          </Alert>
        )}

        {materialsQuery.isLoading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3" aria-busy="true">
            {Array.from({ length: 6 }).map((_, idx) => (
              <Skeleton key={idx} className="h-52 w-full rounded-xl" />
            ))}
          </div>
        ) : materials.length === 0 ? (
          <EmptyState
            headingLevel={2}
            title="No study materials match these filters"
            description="Try clearing your search or selecting a different subject or chapter."
          />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {materials.map((m) => (
                <LearningMaterialCard key={m._id} material={m} onDownload={handleDownload} />
              ))}
            </div>

            {pagination.pages > 1 && (
              <div className="flex items-center justify-between border-t border-slate-200 pt-4 text-sm text-slate-600">
                <span>
                  Page {pagination.page} of {pagination.pages} ({pagination.total} total)
                </span>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={pagination.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={pagination.page >= pagination.pages}
                    onClick={() => setPage((p) => Math.min(pagination.pages, p + 1))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </DashboardLayout>
  );
};

export default SubjectLibraryPage;
