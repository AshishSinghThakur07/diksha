// client/src/pages/learning/LearningDashboardPage.jsx
// /dashboard/learn — Student Learning Dashboard (Module 23).

import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BookOpen,
  Bookmark,
  Clock,
  FolderOpen,
  GraduationCap,
  HardDriveDownload,
  PlayCircle,
  Sparkles,
} from 'lucide-react';
import { DashboardLayout } from '../../layouts';
import { useAuth } from '../../context/AuthContext';
import { Button, Card, PageTitle } from '../../components/ui';
import { EmptyState, Skeleton } from '../../components/data-display';
import { Alert } from '../../components/feedback';
import { BookmarkButton } from '../../components/learning/BookmarkButton';
import { describeError, getLearningDashboard } from '../../services/studyMaterialService';
import { formatChapterLabel, materialTypeLabel } from '../../utils/studyMaterialPresentation';
import { useLearningStore } from '../../store/learningStore';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';

const StatTile = ({ label, value, icon: Icon, to }) => {
  const inner = (
    <Card className="h-full transition-shadow hover:shadow-md">
      <Card.Body className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
        </div>
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-50 text-primary-600 shrink-0">
          <Icon className="h-5 w-5" />
        </div>
      </Card.Body>
    </Card>
  );
  return to ? <Link to={to} className="block h-full">{inner}</Link> : inner;
};

const CompactMaterialRow = ({ material }) => (
  <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 hover:border-primary-300 transition-colors">
    <div className="min-w-0 flex-1">
      <Link
        to={`/dashboard/learn/materials/${material._id}`}
        className="block truncate text-sm font-semibold text-slate-900 hover:text-primary-700"
      >
        {material.title}
      </Link>
      <p className="mt-0.5 truncate text-xs text-slate-500">
        {material.subject?.name || material.category}
        {formatChapterLabel(material) ? ` · ${formatChapterLabel(material)}` : ''}
        {` · ${materialTypeLabel(material.materialType)}`}
      </p>
    </div>
    <div className="flex items-center gap-2 shrink-0">
      <BookmarkButton materialId={material._id} isBookmarked={Boolean(material.isBookmarked)} />
      <Link to={`/dashboard/learn/materials/${material._id}`}>
        <Button type="button" size="sm" variant="secondary">Open</Button>
      </Link>
    </div>
  </div>
);

export const LearningDashboardPage = () => {
  const { user } = useAuth();
  const isOnline = useNetworkStatus();
  const offlineItems = useLearningStore((s) => s.offlineItems);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['learning-dashboard', user?._id],
    queryFn: getLearningDashboard,
    enabled: Boolean(user?._id) && isOnline,
    staleTime: 60 * 1000,
  });

  const savedOffline = offlineItems.filter((item) => item.status === 'saved');
  const firstName = user?.fullName?.split(' ')[0] || 'Student';
  const summary = data?.activitySummary || {
    availableMaterialsCount: 0,
    subjectsCount: 0,
    accessedMaterialsCount: 0,
    totalAccessEvents: 0,
    bookmarkCount: 0,
  };

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Welcome Hero */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas px-3 py-1 text-xs font-semibold text-muted">
              <GraduationCap aria-hidden="true" className="h-3.5 w-3.5" />
              DIKSHA Learning Hub
            </div>
            <PageTitle className="mb-1">Welcome back, {firstName}</PageTitle>
            <p className="text-sm text-muted">
              Explore subject notes, resume recent lessons, bookmark key topics, and access saved offline resources.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/dashboard/learn/subjects">
              <Button type="button" variant="secondary">
                <FolderOpen className="h-4 w-4 mr-1.5" />
                Browse Subjects
              </Button>
            </Link>
            <Link to="/dashboard/learn/offline">
              <Button type="button" variant="secondary">
                <HardDriveDownload className="h-4 w-4 mr-1.5" />
                Offline Library ({savedOffline.length})
              </Button>
            </Link>
          </div>
        </div>

        {!isOnline && (
          <Alert variant="warning" title="Offline Mode Active">
            <p>
              You are currently offline. Live dashboards cannot refresh, but your{' '}
              <Link to="/dashboard/learn/offline" className="font-semibold underline">
                {savedOffline.length} offline-saved resource(s)
              </Link>{' '}
              remain available.
            </p>
          </Alert>
        )}

        {error && isOnline && (
          <Alert variant="error" title="Could not load learning dashboard">
            <p>{describeError(error).message}</p>
            <Button type="button" size="sm" variant="secondary" className="mt-2" onClick={() => refetch()}>
              Retry
            </Button>
          </Alert>
        )}

        {isLoading && isOnline ? (
          <div className="space-y-4" aria-busy="true">
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-24 w-full rounded-xl" />
              ))}
            </div>
            <Skeleton className="h-48 w-full rounded-xl" />
          </div>
        ) : (
          <>
            {/* Activity Summary */}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
              <StatTile label="Available Resources" value={summary.availableMaterialsCount} icon={BookOpen} to="/dashboard/learn/subjects" />
              <StatTile label="Subjects" value={summary.subjectsCount} icon={FolderOpen} to="/dashboard/learn/subjects" />
              <StatTile label="Materials Studied" value={summary.accessedMaterialsCount} icon={Clock} />
              <StatTile label="Bookmarks" value={summary.bookmarkCount} icon={Bookmark} />
              <StatTile label="Saved Offline" value={savedOffline.length} icon={HardDriveDownload} to="/dashboard/learn/offline" />
            </div>

            {/* Continue Learning */}
            {data?.continueLearning && (
              <Card className="border-primary-200 bg-primary-50/40">
                <Card.Body className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-primary-700">
                      <PlayCircle className="h-4 w-4" />
                      Continue Learning
                    </span>
                    <h2 className="text-lg font-bold text-slate-900">{data.continueLearning.title}</h2>
                    <p className="text-xs text-slate-600">
                      {data.continueLearning.subject?.name || data.continueLearning.category}
                      {formatChapterLabel(data.continueLearning) ? ` · ${formatChapterLabel(data.continueLearning)}` : ''}
                    </p>
                  </div>
                  <Link to={`/dashboard/learn/materials/${data.continueLearning._id}`}>
                    <Button type="button" variant="primary">Open Material</Button>
                  </Link>
                </Card.Body>
              </Card>
            )}

            {/* Available Subjects */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-slate-900">Your Subjects</h2>
                <Link to="/dashboard/learn/subjects" className="text-sm font-medium text-primary-700 hover:underline">
                  Explore Subject Library →
                </Link>
              </div>
              {(data?.subjects || []).length === 0 ? (
                <EmptyState
                  headingLevel={3}
                  title="No subject materials published yet"
                  description="Check back soon or browse your general study materials."
                  action={
                    <Link to="/dashboard/material">
                      <Button type="button" variant="secondary">Open All Materials</Button>
                    </Link>
                  }
                />
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {data.subjects.map((subj) => (
                    <Link key={subj.subjectId} to={`/dashboard/learn/subjects/${subj.subjectId}`} className="block">
                      <Card className="h-full transition-shadow hover:shadow-md hover:border-primary-300">
                        <Card.Body className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-base font-semibold text-slate-900">{subj.name}</h3>
                            <span className="rounded-full bg-primary-50 px-2.5 py-0.5 text-xs font-semibold text-primary-700">
                              {subj.materialCount} item{subj.materialCount === 1 ? '' : 's'}
                            </span>
                          </div>
                          {subj.subjectCode && (
                            <p className="font-mono text-xs text-slate-500">{subj.subjectCode}</p>
                          )}
                          <p className="text-xs text-slate-600">
                            {subj.chapterCount} chapter{subj.chapterCount === 1 ? '' : 's'} organized
                          </p>
                        </Card.Body>
                      </Card>
                    </Link>
                  ))}
                </div>
              )}
            </section>

            {/* Recent & Bookmarked Columns */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <section className="space-y-3">
                <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                  <Clock className="h-4 w-4 text-primary-600" />
                  Recently Accessed
                </h2>
                {(data?.recentMaterials || []).length === 0 ? (
                  <EmptyState
                    headingLevel={3}
                    title="No recent study activity"
                    description="Materials you preview or open will appear here for quick continuation."
                  />
                ) : (
                  <div className="space-y-2.5">
                    {data.recentMaterials.map((m) => (
                      <CompactMaterialRow key={m._id} material={m} />
                    ))}
                  </div>
                )}
              </section>

              <section className="space-y-3">
                <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                  <Bookmark className="h-4 w-4 text-amber-600" />
                  Bookmarked Resources
                </h2>
                {(data?.bookmarkedMaterials || []).length === 0 ? (
                  <EmptyState
                    headingLevel={3}
                    title="No bookmarked resources yet"
                    description="Bookmark important notes or question banks to pin them here."
                  />
                ) : (
                  <div className="space-y-2.5">
                    {data.bookmarkedMaterials.map((m) => (
                      <CompactMaterialRow key={m._id} material={m} />
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Recently Published */}
            <section className="space-y-3">
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <Sparkles className="h-4 w-4 text-emerald-600" />
                Recently Published
              </h2>
              {(data?.recentlyPublished || []).length === 0 ? (
                <p className="text-sm text-slate-500">No newly published materials available yet.</p>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {data.recentlyPublished.map((m) => (
                    <CompactMaterialRow key={m._id} material={m} />
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </DashboardLayout>
  );
};

export default LearningDashboardPage;
