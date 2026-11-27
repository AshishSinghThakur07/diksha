// client/src/pages/community/CommunityPage.jsx
// /dashboard/communities — Batch Community & Discussion Workspace (Module 20).

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Lock, MessageSquare, Plus, Shield, Users } from 'lucide-react';
import { DashboardLayout } from '../../layouts';
import { Button, Card, PageTitle } from '../../components/ui';
import { Alert, Modal, useToast } from '../../components/feedback';
import Tabs, { tabId, tabPanelId } from '../../components/ui/Tabs';
import {
  CommunityCard,
  CommunityEmptyState,
  CommunityErrorState,
  CommunityFeed,
  CommunityFilters,
  CommunityGuidelines,
  CommunityLoadingSkeleton,
  CommunityPostEditor,
  CommunitySettingsPanel,
  ModerationQueue,
  PostDetailsModal,
  ReactionBar,
  ReportDialog,
} from '../../components/community';
import {
  createPost,
  deletePost,
  deletePostAttachment,
  describeError,
  getCommunityDetails,
  getCommunityFeed,
  listCommunities,
  updatePost,
  uploadPostAttachment,
} from '../../services/communityService';

const DEFAULT_FILTERS = {
  search: '',
  postType: '',
  pinnedOnly: false,
  page: 1,
  limit: 12,
};

export const CommunityPage = () => {
  const { communityId: routeCommunityId } = useParams();
  const navigate = useNavigate();
  const { addToast } = useToast();

  // Communities list state
  const [communities, setCommunities] = useState([]);
  const [meta, setMeta] = useState({ postTypes: [], parentAccessDisabled: false });
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState(null);

  // Selected batch community workspace
  const [selectedId, setSelectedId] = useState(routeCommunityId || '');
  const [activeCommunity, setActiveCommunity] = useState(null);
  const [activeTab, setActiveTab] = useState('feed');

  // Feed state
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [feedData, setFeedData] = useState({ posts: [], pagination: { page: 1, pages: 1, total: 0 }, capabilities: {} });
  const [feedLoading, setFeedLoading] = useState(false);
  const [feedError, setFeedError] = useState(null);

  // Composer / Edit state
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingPost, setEditingPost] = useState(null);
  const [savingPost, setSavingPost] = useState(false);
  const [postFormError, setPostFormError] = useState(null);

  // Modals & row action state
  const [threadModal, setThreadModal] = useState({ open: false, post: null });
  const [reportModal, setReportModal] = useState({ open: false, target: null });
  const [deleteConfirm, setDeleteConfirm] = useState({ open: false, post: null });
  const [actionPendingId, setActionPendingId] = useState(null);
  const [actionError, setActionError] = useState('');

  const loadCommunitiesList = useCallback(async () => {
    setListLoading(true);
    setListError(null);
    try {
      const res = await listCommunities({ limit: 50 });
      const items = res.communities || [];
      setCommunities(items);
      setMeta(res.meta || { postTypes: [] });

      if (routeCommunityId) {
        setSelectedId(routeCommunityId);
      } else if (!selectedId && items.length > 0) {
        setSelectedId(items[0].id);
      } else if (selectedId && !items.some((c) => c.id === selectedId)) {
        setSelectedId(items[0]?.id || '');
      }
    } catch (err) {
      setListError(describeError(err));
    } finally {
      setListLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeCommunityId]);

  const loadSelectedDetails = useCallback(async (id) => {
    if (!id) {
      setActiveCommunity(null);
      return;
    }
    try {
      const res = await getCommunityDetails(id);
      setActiveCommunity(res.community);
      if (res.meta) setMeta((prev) => ({ ...prev, ...res.meta }));
    } catch (err) {
      setFeedError(describeError(err));
    }
  }, []);

  const loadFeed = useCallback(async (id = selectedId) => {
    if (!id) return;
    setFeedLoading(true);
    setFeedError(null);
    try {
      const res = await getCommunityFeed(id, filters);
      setFeedData(res);
    } catch (err) {
      setFeedError(describeError(err));
    } finally {
      setFeedLoading(false);
    }
  }, [selectedId, filters]);

  useEffect(() => {
    loadCommunitiesList();
  }, [loadCommunitiesList]);

  useEffect(() => {
    if (routeCommunityId && routeCommunityId !== selectedId) {
      setSelectedId(routeCommunityId);
    }
  }, [routeCommunityId, selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    setActiveTab('feed');
    setComposerOpen(false);
    setEditingPost(null);
    setActionError('');
    loadSelectedDetails(selectedId);
    loadFeed(selectedId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  useEffect(() => {
    if (selectedId && activeTab === 'feed') {
      loadFeed(selectedId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters]);

  const selectCommunity = (comm) => {
    setFilters(DEFAULT_FILTERS);
    setSelectedId(comm.id);
    if (routeCommunityId) navigate(`/dashboard/communities/${comm.id}`);
  };

  const capabilities = activeCommunity?.capabilities || feedData?.capabilities || {};

  const tabs = useMemo(() => {
    const base = [{ id: 'feed', label: 'Discussion Feed' }];
    if (capabilities.canModerate) base.push({ id: 'moderation', label: 'Moderation Queue' });
    if (capabilities.canManage) base.push({ id: 'settings', label: 'Rules & Settings' });
    return base;
  }, [capabilities.canModerate, capabilities.canManage]);

  const handleSavePost = async ({ payload, queuedFiles }) => {
    if (!selectedId) return false;
    setSavingPost(true);
    setPostFormError(null);
    try {
      let savedPost = editingPost
        ? await updatePost(selectedId, editingPost.id, payload)
        : await createPost(selectedId, payload);

      if (queuedFiles.length > 0) {
        const failed = [];
        for (const file of queuedFiles) {
          try {
            const att = await uploadPostAttachment(selectedId, savedPost.id, file);
            savedPost = {
              ...savedPost,
              attachments: [...(savedPost.attachments || []), att],
            };
          } catch (uploadErr) {
            failed.push(`${file.name}: ${describeError(uploadErr).message}`);
          }
        }
        if (failed.length > 0) {
          setEditingPost(savedPost);
          setComposerOpen(true);
          setPostFormError({
            message: `Post saved, but ${failed.length} attachment(s) failed: ${failed.join(' | ')}`,
            fieldErrors: {},
          });
          setSavingPost(false);
          await loadFeed(selectedId);
          return false;
        }
      }

      addToast(editingPost ? 'Post updated.' : 'Post published to batch community.', 'success');
      setEditingPost(null);
      setComposerOpen(false);
      await Promise.all([loadFeed(selectedId), loadSelectedDetails(selectedId)]);
      return true;
    } catch (err) {
      const parsed = describeError(err);
      setPostFormError(parsed);
      return false;
    } finally {
      setSavingPost(false);
    }
  };

  const handleDeleteExistingAttachment = async (attachmentId) => {
    if (!editingPost || !selectedId) return;
    setPostFormError(null);
    try {
      await deletePostAttachment(selectedId, editingPost.id, attachmentId);
      setEditingPost((prev) =>
        prev
          ? {
              ...prev,
              attachments: (prev.attachments || []).filter((a) => a.attachmentId !== attachmentId),
            }
          : prev
      );
      addToast('Attachment deleted.', 'success');
    } catch (err) {
      setPostFormError(describeError(err));
    }
  };

  const handleTogglePin = async (post) => {
    setActionPendingId(post.id);
    setActionError('');
    try {
      await updatePost(selectedId, post.id, { isPinned: !post.isPinned });
      addToast(post.isPinned ? 'Post unpinned.' : 'Post pinned to top.', 'success');
      await loadFeed(selectedId);
    } catch (err) {
      setActionError(describeError(err).message);
    } finally {
      setActionPendingId(null);
    }
  };

  const handleToggleLock = async (post) => {
    setActionPendingId(post.id);
    setActionError('');
    try {
      await updatePost(selectedId, post.id, { isLocked: !post.isLocked });
      addToast(post.isLocked ? 'Discussion thread unlocked.' : 'Discussion thread locked.', 'success');
      await loadFeed(selectedId);
    } catch (err) {
      setActionError(describeError(err).message);
    } finally {
      setActionPendingId(null);
    }
  };

  const confirmDeletePost = async () => {
    const post = deleteConfirm.post;
    if (!post || !selectedId) return;
    setActionPendingId(post.id);
    setActionError('');
    try {
      await deletePost(selectedId, post.id, {});
      addToast('Post removed.', 'success');
      setDeleteConfirm({ open: false, post: null });
      await Promise.all([loadFeed(selectedId), loadSelectedDetails(selectedId)]);
    } catch (err) {
      setActionError(describeError(err).message);
      setDeleteConfirm({ open: false, post: null });
    } finally {
      setActionPendingId(null);
    }
  };

  const handleReactionSynced = (res) => {
    if (!res || res.targetType !== 'post') return;
    setFeedData((prev) => ({
      ...prev,
      posts: prev.posts.map((p) =>
        p.id === res.targetId
          ? { ...p, myReaction: res.myReaction, reactionCounts: res.reactionCounts }
          : p
      ),
    }));
  };

  const hasActiveFilters = Boolean(filters.search || filters.postType || filters.pinnedOnly);

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <PageTitle
            title="Batch Communities"
            subtitle="Interactive batch discussions, academic Q&A, study resource sharing, and teacher moderation"
          />

          {activeCommunity && capabilities.canPost && (
            <Button
              type="button"
              onClick={() => {
                setEditingPost(null);
                setPostFormError(null);
                setComposerOpen((p) => !p);
                setActiveTab('feed');
              }}
            >
              <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
              {composerOpen && !editingPost ? 'Close Composer' : 'New Discussion Post'}
            </Button>
          )}
        </div>

        {listError && (
          <CommunityErrorState
            title="Could not fetch batch communities"
            error={listError}
            onRetry={loadCommunitiesList}
            retrying={listLoading}
          />
        )}

        {listLoading && !communities.length ? (
          <CommunityLoadingSkeleton count={2} />
        ) : !communities.length && !listError ? (
          <CommunityEmptyState variant={meta?.parentAccessDisabled ? 'parent_disabled' : 'no_communities'} />
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Batch Communities Switcher */}
            <aside className="space-y-3 lg:col-span-4">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-600">
                Your Batch Spaces ({communities.length})
              </h2>
              <div className="space-y-3">
                {communities.map((comm) => (
                  <CommunityCard
                    key={comm.id}
                    community={comm}
                    selected={comm.id === selectedId}
                    onSelect={selectCommunity}
                  />
                ))}
              </div>
            </aside>

            {/* Active Community Discussion Space */}
            <section className="space-y-4 lg:col-span-8">
              {activeCommunity && (
                <>
                  <Card>
                    <Card.Body className="flex flex-wrap items-center justify-between gap-3 p-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-lg font-semibold text-slate-900">{activeCommunity.title}</h2>
                          {activeCommunity.status === 'locked' && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                              <Lock className="h-3 w-3" />
                              Locked
                            </span>
                          )}
                          {capabilities.isParentReadOnly && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                              Parent Read-Only View
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {activeCommunity.batch?.batchCode} · {activeCommunity.branch?.name} ·{' '}
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3 w-3" /> {activeCommunity.batch?.studentCount ?? 0} students
                          </span>{' '}
                          ·{' '}
                          <span className="inline-flex items-center gap-1">
                            <MessageSquare className="h-3 w-3" /> {activeCommunity.postCount ?? 0} posts
                          </span>
                        </p>
                      </div>

                      {capabilities.isStaffModerator && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700">
                          <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                          Batch Moderator
                        </span>
                      )}
                    </Card.Body>
                  </Card>

                  <Tabs
                    tabs={tabs}
                    value={activeTab}
                    onChange={(nextTab) => {
                      setActionError('');
                      setActiveTab(nextTab);
                    }}
                    idPrefix="community"
                    label="Batch Community Workspace Tabs"
                  />

                  <div
                    role="tabpanel"
                    id={tabPanelId('community', activeTab)}
                    aria-labelledby={tabId('community', activeTab)}
                    tabIndex={0}
                    className="space-y-4 focus:outline-none"
                  >
                    {activeTab === 'feed' && (
                      <>
                        <CommunityGuidelines
                          community={activeCommunity}
                          onOpenSettings={capabilities.canManage ? () => setActiveTab('settings') : undefined}
                        />

                        {(composerOpen || editingPost) && capabilities.canPost && (
                          <CommunityPostEditor
                            editing={editingPost}
                            postTypes={meta.postTypes || []}
                            canPin={Boolean(capabilities.canPin)}
                            canAttach={Boolean(capabilities.canAttach)}
                            onSubmit={handleSavePost}
                            onDeleteAttachment={editingPost ? handleDeleteExistingAttachment : undefined}
                            onCancel={() => {
                              setEditingPost(null);
                              setComposerOpen(false);
                              setPostFormError(null);
                            }}
                            saving={savingPost}
                            errorState={postFormError}
                          />
                        )}

                        {activeCommunity.status === 'active' && !capabilities.canPost && !capabilities.isParentReadOnly && (
                          <Alert variant="info" title="Posting restricted">
                            Student post creation is disabled in this batch. You can still participate via comments and reactions where allowed.
                          </Alert>
                        )}

                        <CommunityFilters
                          filters={filters}
                          onChange={setFilters}
                          onRefresh={() => loadFeed(selectedId)}
                          postTypes={meta.postTypes || []}
                          loading={feedLoading}
                        />

                        {feedError ? (
                          <CommunityErrorState
                            title="Could not load community feed"
                            error={feedError}
                            onRetry={() => loadFeed(selectedId)}
                            retrying={feedLoading}
                          />
                        ) : feedLoading && !feedData.posts.length ? (
                          <CommunityLoadingSkeleton count={3} />
                        ) : (
                          <CommunityFeed
                            communityId={selectedId}
                            posts={feedData.posts}
                            pagination={feedData.pagination}
                            onPageChange={(page) => setFilters((p) => ({ ...p, page }))}
                            onOpenThread={(post) => setThreadModal({ open: true, post })}
                            onEdit={(post) => {
                              setEditingPost(post);
                              setComposerOpen(true);
                              setPostFormError(null);
                            }}
                            onDelete={(post) => setDeleteConfirm({ open: true, post })}
                            onTogglePin={handleTogglePin}
                            onToggleLock={handleToggleLock}
                            onReport={(targetType, item) =>
                              setReportModal({
                                open: true,
                                target: {
                                  targetType,
                                  targetId: item.id,
                                  preview: item.title || item.content,
                                },
                              })
                            }
                            renderReactionBar={(post) => (
                              <ReactionBar
                                communityId={selectedId}
                                targetType="post"
                                targetId={post.id}
                                reactionCounts={post.reactionCounts}
                                myReaction={post.myReaction}
                                canReact={post.canReact}
                                onSynced={handleReactionSynced}
                              />
                            )}
                            actionPendingId={actionPendingId}
                            actionError={actionError}
                            onDismissActionError={() => setActionError('')}
                            emptyState={
                              <CommunityEmptyState
                                variant="feed"
                                hasActiveFilters={hasActiveFilters}
                                onClearFilters={() => setFilters(DEFAULT_FILTERS)}
                                onCreatePost={
                                  capabilities.canPost
                                    ? () => {
                                        setEditingPost(null);
                                        setComposerOpen(true);
                                      }
                                    : undefined
                                }
                              />
                            }
                          />
                        )}
                      </>
                    )}

                    {activeTab === 'moderation' && capabilities.canModerate && (
                      <ModerationQueue
                        communityId={selectedId}
                        onContentModerated={() => {
                          loadFeed(selectedId);
                          loadSelectedDetails(selectedId);
                        }}
                      />
                    )}

                    {activeTab === 'settings' && capabilities.canManage && (
                      <CommunitySettingsPanel
                        community={activeCommunity}
                        onSaved={(res) => {
                          if (res?.community) setActiveCommunity(res.community);
                          loadCommunitiesList();
                          loadFeed(selectedId);
                        }}
                      />
                    )}
                  </div>
                </>
              )}
            </section>
          </div>
        )}

        <PostDetailsModal
          communityId={selectedId}
          postId={threadModal.post?.id}
          initialPost={threadModal.post}
          capabilities={capabilities}
          isOpen={threadModal.open}
          onClose={() => setThreadModal({ open: false, post: null })}
          onPostUpdated={(updatedPost) => {
            setFeedData((prev) => ({
              ...prev,
              posts: prev.posts.map((p) => (p.id === updatedPost.id ? { ...p, ...updatedPost } : p)),
            }));
          }}
          onReport={(targetType, item) =>
            setReportModal({
              open: true,
              target: {
                targetType,
                targetId: item.id,
                preview: item.title || item.content,
              },
            })
          }
        />

        <ReportDialog
          communityId={selectedId}
          target={reportModal.target}
          isOpen={reportModal.open}
          onClose={() => setReportModal({ open: false, target: null })}
          onSubmitted={() => addToast('Report submitted to batch moderators.', 'success')}
        />

        <Modal
          isOpen={deleteConfirm.open}
          onClose={() => !actionPendingId && setDeleteConfirm({ open: false, post: null })}
          title="Remove Discussion Post"
          size="sm"
          footer={
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={Boolean(actionPendingId)}
                onClick={() => setDeleteConfirm({ open: false, post: null })}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                variant="primary"
                className="bg-rose-600 hover:bg-rose-700"
                disabled={Boolean(actionPendingId)}
                onClick={confirmDeletePost}
              >
                {actionPendingId ? 'Removing...' : 'Remove Post'}
              </Button>
            </div>
          }
        >
          <p className="text-sm text-slate-700">
            Remove this post and its discussion replies from the batch community? Attached files will be cleaned up automatically.
          </p>
        </Modal>
      </div>
    </DashboardLayout>
  );
};

export default CommunityPage;
