// client/src/pages/learning/MaterialDetailPage.jsx
// /dashboard/learn/materials/:materialId — Material Detail, Viewer, Bookmarks, Offline & Related Materials (Module 23).

import React, { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Calendar, Download, ExternalLink, UserCheck } from 'lucide-react';
import { DashboardLayout } from '../../layouts';
import { Button, Card, PageTitle } from '../../components/ui';
import { EmptyState, Skeleton } from '../../components/data-display';
import { Alert, useToast } from '../../components/feedback';
import { BookmarkButton } from '../../components/learning/BookmarkButton';
import { LearningBreadcrumbs } from '../../components/learning/ChapterNavigator';
import { MaterialViewer } from '../../components/learning/MaterialViewer';
import { OfflineSaveButton } from '../../components/learning/OfflineSaveButton';
import { useOfflineMaterials } from '../../hooks/useOfflineMaterials';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import {
  describeError,
  downloadStudyMaterialResource,
  getMyStudyLibrary,
  getStudyMaterialById,
  recordMaterialAccess,
} from '../../services/studyMaterialService';
import { formatFileSize } from '../../utils/filePresentation';
import {
  difficultyLabel,
  formatChapterLabel,
  languageLabel,
  materialTypeLabel,
} from '../../utils/studyMaterialPresentation';

export const MaterialDetailPage = () => {
  const { materialId } = useParams();
  const queryClient = useQueryClient();
  const { addToast } = useToast();
  const loggedRef = useRef('');
  const isOnline = useNetworkStatus();
  const { offlineItems, openOfflinePreview } = useOfflineMaterials();
  const [offlineFallback, setOfflineFallback] = useState(null);

  const savedOfflineRecord = offlineItems.find(
    (item) => item.materialId === materialId && item.status === 'saved'
  );

  const materialQuery = useQuery({
    queryKey: ['learning-material', materialId],
    queryFn: () => getStudyMaterialById(materialId),
    enabled: Boolean(materialId) && isOnline,
  });

  const material = materialQuery.data || (
    !isOnline && savedOfflineRecord
      ? {
          _id: savedOfflineRecord.materialId,
          title: savedOfflineRecord.title,
          category: savedOfflineRecord.category,
          chapterTitle: savedOfflineRecord.chapterTitle,
          chapterNumber: savedOfflineRecord.chapterNumber,
          materialType: 'file',
          file: {
            originalName: savedOfflineRecord.originalName,
            mimeType: savedOfflineRecord.mimeType,
            sizeBytes: savedOfflineRecord.sizeBytes,
          },
          subject: savedOfflineRecord.subjectName ? { name: savedOfflineRecord.subjectName } : null,
        }
      : null
  );

  useEffect(() => {
    let revokeFn = null;
    let active = true;
    if (!isOnline && savedOfflineRecord) {
      openOfflinePreview(materialId).then((res) => {
        if (!active) {
          res?.revoke?.();
          return;
        }
        if (res) {
          revokeFn = res.revoke;
          setOfflineFallback(res.url);
        }
      });
    } else {
      setOfflineFallback(null);
    }
    return () => {
      active = false;
      revokeFn?.();
    };
  }, [isOnline, savedOfflineRecord, materialId, openOfflinePreview]);

  useEffect(() => {
    if (!isOnline || !material?._id || loggedRef.current === material._id) return;
    loggedRef.current = material._id;
    recordMaterialAccess(material._id)
      .then(() => {
        queryClient.invalidateQueries({ queryKey: ['learning-dashboard'] });
      })
      .catch(() => {});
  }, [isOnline, material?._id, queryClient]);

  const relatedQuery = useQuery({
    queryKey: ['learning-related', material?.subjectId],
    queryFn: () => getMyStudyLibrary({ subjectId: material.subjectId, limit: 5 }),
    enabled: Boolean(material?.subjectId),
    staleTime: 60 * 1000,
  });

  const related = (relatedQuery.data?.materials || []).filter((m) => m._id !== materialId).slice(0, 4);

  const handleDownload = async () => {
    if (!material) return;
    try {
      await downloadStudyMaterialResource(material);
    } catch (err) {
      addToast(describeError(err).message, 'error');
    }
  };

  if (materialQuery.isLoading) {
    return (
      <DashboardLayout>
        <div className="mx-auto max-w-5xl space-y-4" aria-busy="true">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-44 w-full rounded-xl" />
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      </DashboardLayout>
    );
  }

  if (materialQuery.error || !material) {
    return (
      <DashboardLayout>
        <div className="mx-auto max-w-4xl space-y-4">
          <Alert variant="error" title="Could not open study material">
            <p>{describeError(materialQuery.error).message}</p>
            <div className="mt-3 flex gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => materialQuery.refetch()}>
                Retry
              </Button>
              <Link to="/dashboard/learn/subjects">
                <Button type="button" size="sm" variant="primary">Back to Library</Button>
              </Link>
            </div>
          </Alert>
        </div>
      </DashboardLayout>
    );
  }

  const chapter = formatChapterLabel(material);

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <LearningBreadcrumbs
            subject={material.subject}
            chapterLabel={chapter}
            materialTitle={material.title}
          />
          <Link to="/dashboard/learn/subjects" className="inline-flex items-center gap-1 text-xs font-medium text-primary-700 hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Subject Library
          </Link>
        </div>

        {/* Material Overview Card */}
        <Card>
          <Card.Body className="space-y-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-primary-50 border border-primary-100 px-2.5 py-0.5 font-semibold text-primary-700">
                    {material.category}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-700">
                    {materialTypeLabel(material.materialType)}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-700">
                    {difficultyLabel(material.difficultyLevel)}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-700">
                    {languageLabel(material.language)}
                  </span>
                </div>

                <PageTitle>{material.title}</PageTitle>
                {material.description && (
                  <p className="text-sm text-slate-600 whitespace-pre-line leading-relaxed">{material.description}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <BookmarkButton materialId={material._id} isBookmarked={Boolean(material.isBookmarked)} size="md" />
                <OfflineSaveButton material={material} />
                {isOnline && (
                  <Button type="button" variant="primary" onClick={handleDownload}>
                    {material.materialType === 'file' ? (
                      <>
                        <Download className="h-4 w-4 mr-1.5" />
                        Download
                      </>
                    ) : (
                      <>
                        <ExternalLink className="h-4 w-4 mr-1.5" />
                        Open Resource
                      </>
                    )}
                  </Button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 text-xs text-slate-600 sm:grid-cols-3">
              <div className="flex items-center gap-1.5">
                <UserCheck className="h-4 w-4 text-slate-400" />
                <span>Instructor: <strong>{material.creator?.fullName || 'Institute Faculty'}</strong></span>
              </div>
              <div className="flex items-center gap-1.5">
                <Calendar className="h-4 w-4 text-slate-400" />
                <span>
                  Published:{' '}
                  <strong>
                    {material.publishedAt
                      ? new Date(material.publishedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
                      : 'Recently'}
                  </strong>
                </span>
              </div>
              {material.file && (
                <div>
                  File: <strong>{material.file.originalName}</strong> ({formatFileSize(material.file.sizeBytes)})
                </div>
              )}
            </div>
          </Card.Body>
        </Card>

        {/* Reusable Material Viewer */}
        <MaterialViewer
          material={material}
          offlineBlobUrl={offlineFallback}
          isOfflineMode={!isOnline}
          onDownload={handleDownload}
        />

        {/* Related Materials */}
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Related Materials</h2>
          {related.length === 0 ? (
            <EmptyState
              headingLevel={3}
              title="No related materials in this subject yet"
              description="Explore the Subject Library for additional resources."
            />
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {related.map((item) => (
                <Link key={item._id} to={`/dashboard/learn/materials/${item._id}`} className="block">
                  <Card className="h-full transition-shadow hover:shadow-md">
                    <Card.Body className="space-y-1">
                      <h3 className="text-sm font-semibold text-slate-900">{item.title}</h3>
                      <p className="text-xs text-slate-500">
                        {item.category}
                        {formatChapterLabel(item) ? ` · ${formatChapterLabel(item)}` : ''}
                      </p>
                    </Card.Body>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </DashboardLayout>
  );
};

export default MaterialDetailPage;
