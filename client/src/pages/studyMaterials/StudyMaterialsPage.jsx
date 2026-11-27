// client/src/pages/studyMaterials/StudyMaterialsPage.jsx
// /dashboard/material — Role-aware Study Material Library & Management Workspace (Module 22).

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, FolderCog, Plus } from 'lucide-react';
import { DashboardLayout } from '../../layouts';
import { useAuth } from '../../context/AuthContext';
import { Button, PageTitle } from '../../components/ui';
import Tabs, { tabId, tabPanelId } from '../../components/ui/Tabs';
import { EmptyState, Skeleton } from '../../components/data-display';
import { Alert, ConfirmationDialog, useToast } from '../../components/feedback';
import {
  StudyMaterialCard,
  StudyMaterialCategoriesModal,
  StudyMaterialDetailModal,
  StudyMaterialFilters,
  StudyMaterialFormModal,
} from '../../components/studyMaterials';
import {
  archiveStudyMaterial,
  createStudyMaterial,
  deleteStudyMaterial,
  describeError,
  downloadStudyMaterialResource,
  getMyStudyLibrary,
  getMyStudyUploads,
  getStudyMaterialMeta,
  listStudyMaterials,
  publishStudyMaterial,
  restoreStudyMaterial,
  unpublishStudyMaterial,
  updateStudyMaterial,
  updateStudyMaterialCategories,
} from '../../services/studyMaterialService';

const DEFAULT_FILTERS = {
  search: '',
  subjectId: '',
  courseId: '',
  category: '',
  materialType: '',
  difficultyLevel: '',
  batchId: '',
  status: '',
  sortBy: 'publishedAt',
  sortOrder: 'desc',
  page: 1,
  limit: 12,
};

export const StudyMaterialsPage = () => {
  const { user } = useAuth();
  const { addToast } = useToast();
  const role = user?.role;
  const isStaff = ['owner', 'admin', 'teacher'].includes(role);
  const isInstituteAdmin = role === 'owner';

  const [activeTab, setActiveTab] = useState('library');
  const [meta, setMeta] = useState({ categories: [], subjects: [], courses: [], batches: [], sessions: [], branches: [] });
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [dataset, setDataset] = useState({ materials: [], pagination: { page: 1, pages: 1, total: 0 } });
  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState(null);
  const [savingForm, setSavingForm] = useState(false);
  const [formError, setFormError] = useState(null);

  const [detailMaterial, setDetailMaterial] = useState(null);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [savingCats, setSavingCats] = useState(false);
  const [catError, setCatError] = useState(null);

  const [busyId, setBusyId] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);

  const tabs = useMemo(() => {
    if (!isStaff) return [{ id: 'library', label: 'Study Library' }];
    return [
      { id: 'library', label: 'Published Library' },
      { id: 'uploads', label: 'My Uploads' },
      { id: 'manage', label: 'Manage All' },
    ];
  }, [isStaff]);

  const loadMeta = useCallback(async () => {
    try {
      const m = await getStudyMaterialMeta();
      setMeta(m || {});
    } catch {
      // List endpoint surfaces critical connectivity errors cleanly
    }
  }, []);

  const loadMaterials = useCallback(async () => {
    setLoading(true);
    setErrorState(null);
    try {
      let res;
      if (activeTab === 'uploads') {
        res = await getMyStudyUploads(filters);
      } else if (activeTab === 'manage') {
        res = await listStudyMaterials(filters);
      } else {
        res = await getMyStudyLibrary(filters);
      }
      setDataset(res || { materials: [], pagination: { page: 1, pages: 1, total: 0 } });
    } catch (err) {
      setErrorState(describeError(err));
    } finally {
      setLoading(false);
    }
  }, [activeTab, filters]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    loadMaterials();
  }, [loadMaterials]);

  const handleSaveMaterial = async (payload) => {
    setSavingForm(true);
    setFormError(null);
    try {
      if (editingMaterial) {
        await updateStudyMaterial(editingMaterial._id, payload);
        addToast('Study material updated.', 'success');
      } else {
        await createStudyMaterial(payload);
        addToast('Study material created.', 'success');
      }
      setFormOpen(false);
      setEditingMaterial(null);
      loadMaterials();
    } catch (err) {
      setFormError(describeError(err));
    } finally {
      setSavingForm(false);
    }
  };

  const handleDownload = async (material) => {
    try {
      await downloadStudyMaterialResource(material);
    } catch (err) {
      addToast(describeError(err).message, 'error');
    }
  };

  const runLifecycleAction = async (material, fn, successMessage) => {
    setBusyId(material._id);
    try {
      await fn(material._id);
      addToast(successMessage, 'success');
      loadMaterials();
    } catch (err) {
      addToast(describeError(err).message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setBusyId(confirmDelete._id);
    try {
      await deleteStudyMaterial(confirmDelete._id);
      addToast('Study material deleted.', 'success');
      setConfirmDelete(null);
      loadMaterials();
    } catch (err) {
      addToast(describeError(err).message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveCategories = async (categories) => {
    setSavingCats(true);
    setCatError(null);
    try {
      const updated = await updateStudyMaterialCategories(categories);
      setMeta((prev) => ({ ...prev, categories: updated }));
      setCatModalOpen(false);
      addToast('Study material categories updated.', 'success');
    } catch (err) {
      setCatError(describeError(err).message);
    } finally {
      setSavingCats(false);
    }
  };

  const materials = dataset.materials || [];
  const pagination = dataset.pagination || { page: 1, pages: 1, total: 0 };
  const showManagement = isStaff && activeTab !== 'library';

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-100 text-primary-600">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <PageTitle>Study Materials</PageTitle>
              <p className="text-sm text-slate-500">
                Browse subject notes, practice sheets, and authorized learning resources.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isInstituteAdmin && (
              <Button type="button" variant="secondary" onClick={() => setCatModalOpen(true)}>
                <FolderCog className="h-4 w-4 mr-1.5" />
                Categories
              </Button>
            )}
            {isStaff && (
              <Button
                type="button"
                variant="primary"
                onClick={() => {
                  setEditingMaterial(null);
                  setFormError(null);
                  setFormOpen(true);
                }}
              >
                <Plus className="h-4 w-4 mr-1.5" />
                Add Material
              </Button>
            )}
          </div>
        </div>

        {isStaff && (
          <Tabs
            tabs={tabs}
            value={activeTab}
            onChange={(tab) => {
              setActiveTab(tab);
              setFilters((prev) => ({ ...prev, status: '', page: 1 }));
            }}
            idPrefix="materials"
            label="Study material views"
          />
        )}

        <div
          role={isStaff ? 'tabpanel' : undefined}
          id={isStaff ? tabPanelId('materials', activeTab) : undefined}
          aria-labelledby={isStaff ? tabId('materials', activeTab) : undefined}
          className="space-y-4"
        >
          <StudyMaterialFilters
            filters={filters}
            onChange={setFilters}
            onReset={() => setFilters(DEFAULT_FILTERS)}
            meta={meta}
            showStatusFilter={showManagement}
          />

          {errorState && (
            <Alert variant="error" title="Could not load study materials">
              <p>{errorState.message}</p>
              <Button size="sm" variant="secondary" className="mt-2" onClick={loadMaterials}>
                Retry
              </Button>
            </Alert>
          )}

          {loading ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3" aria-busy="true">
              {Array.from({ length: 6 }).map((_, idx) => (
                <Skeleton key={idx} className="h-56 w-full rounded-xl" />
              ))}
            </div>
          ) : materials.length === 0 ? (
            <EmptyState
              headingLevel={2}
              title="No study materials found"
              description={
                isStaff
                  ? 'Upload notes or share external study resources with your batches.'
                  : 'No published study materials match your current filters yet.'
              }
              action={
                isStaff ? (
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => {
                      setEditingMaterial(null);
                      setFormError(null);
                      setFormOpen(true);
                    }}
                  >
                    Create Study Material
                  </Button>
                ) : null
              }
            />
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {materials.map((m) => (
                  <StudyMaterialCard
                    key={m._id}
                    material={m}
                    showManagement={showManagement}
                    busyId={busyId}
                    onView={(item) => setDetailMaterial(item)}
                    onDownload={handleDownload}
                    onEdit={(item) => {
                      setEditingMaterial(item);
                      setFormError(null);
                      setFormOpen(true);
                    }}
                    onPublish={(item) => runLifecycleAction(item, publishStudyMaterial, 'Study material published.')}
                    onUnpublish={(item) => runLifecycleAction(item, unpublishStudyMaterial, 'Moved back to draft.')}
                    onArchive={(item) => runLifecycleAction(item, archiveStudyMaterial, 'Study material archived.')}
                    onRestore={(item) => runLifecycleAction(item, restoreStudyMaterial, 'Restored to draft.')}
                    onDelete={(item) => setConfirmDelete(item)}
                  />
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
                      onClick={() => setFilters((p) => ({ ...p, page: Math.max(1, p.page - 1) }))}
                    >
                      Previous
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={pagination.page >= pagination.pages}
                      onClick={() => setFilters((p) => ({ ...p, page: Math.min(pagination.pages, p.page + 1) }))}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <StudyMaterialFormModal
        isOpen={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingMaterial(null);
        }}
        editing={editingMaterial}
        meta={meta}
        onSubmit={handleSaveMaterial}
        saving={savingForm}
        errorState={formError}
      />

      <StudyMaterialDetailModal
        material={detailMaterial}
        isOpen={Boolean(detailMaterial)}
        onClose={() => setDetailMaterial(null)}
        onDownload={handleDownload}
      />

      <StudyMaterialCategoriesModal
        isOpen={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        categories={meta.categories || []}
        onSave={handleSaveCategories}
        saving={savingCats}
        error={catError}
      />

      <ConfirmationDialog
        isOpen={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={handleConfirmDelete}
        title="Delete study material?"
        message={`"${confirmDelete?.title || ''}" will be soft-deleted and hidden from students and teachers.`}
        confirmText="Delete"
        isDangerous
        isLoading={Boolean(confirmDelete && busyId === confirmDelete._id)}
      />
    </DashboardLayout>
  );
};

export default StudyMaterialsPage;
