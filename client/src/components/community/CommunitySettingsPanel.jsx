// client/src/components/community/CommunitySettingsPanel.jsx
import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { Button, Card } from '../ui';
import { Input, Select } from '../forms';
import { Alert } from '../feedback';
import { describeError, updateCommunitySettings } from '../../services/communityService';

export const CommunitySettingsPanel = ({
  community,
  onSaved,
}) => {
  const [form, setForm] = useState({
    title: '',
    description: '',
    guidelines: '',
    pinnedGuidelines: true,
    status: 'active',
    allowStudentPosts: true,
    allowComments: true,
    allowReplies: true,
    allowReactions: true,
    allowAttachments: true,
    allowParentReadOnly: false,
    maxPinnedPosts: 3,
  });
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    if (!community) return;
    setForm({
      title: community.title || '',
      description: community.description || '',
      guidelines: community.guidelines || '',
      pinnedGuidelines: Boolean(community.pinnedGuidelines),
      status: community.status || 'active',
      allowStudentPosts: community.settings?.allowStudentPosts !== false,
      allowComments: community.settings?.allowComments !== false,
      allowReplies: community.settings?.allowReplies !== false,
      allowReactions: community.settings?.allowReactions !== false,
      allowAttachments: community.settings?.allowAttachments !== false,
      allowParentReadOnly: Boolean(community.settings?.allowParentReadOnly),
      maxPinnedPosts: Number(community.settings?.maxPinnedPosts || 3),
    });
    setErrorMsg('');
    setSavedNotice('');
  }, [community]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!community) return;
    setSaving(true);
    setErrorMsg('');
    setSavedNotice('');
    try {
      const updated = await updateCommunitySettings(community.id, {
        title: form.title.trim(),
        description: form.description.trim(),
        guidelines: form.guidelines.trim(),
        pinnedGuidelines: form.pinnedGuidelines,
        status: form.status,
        settings: {
          allowStudentPosts: form.allowStudentPosts,
          allowComments: form.allowComments,
          allowReplies: form.allowReplies,
          allowReactions: form.allowReactions,
          allowAttachments: form.allowAttachments,
          allowParentReadOnly: form.allowParentReadOnly,
          maxPinnedPosts: Number(form.maxPinnedPosts) || 3,
        },
      });
      setSavedNotice('Community rules and participation settings updated.');
      onSaved?.(updated);
    } catch (err) {
      setErrorMsg(describeError(err).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <Card.Header>
        <h3 className="text-base font-semibold text-slate-900">Community Rules, Guidelines &amp; Controls</h3>
        <p className="text-xs text-slate-500">Enforced strictly on backend endpoints across students, teachers, and optional parent view</p>
      </Card.Header>

      <Card.Body>
        <form onSubmit={handleSave} className="space-y-4">
          {errorMsg && <Alert variant="error" title="Could not update settings">{errorMsg}</Alert>}
          {savedNotice && <Alert variant="success" onClose={() => setSavedNotice('')}>{savedNotice}</Alert>}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Input
                label="Community Name"
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                required
              />
            </div>

            <Select
              label="Community Status"
              value={form.status}
              onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
              options={[
                { value: 'active', label: 'Active (Open Discussions)' },
                { value: 'locked', label: 'Locked (Read-Only Freeze)' },
                { value: 'inactive', label: 'Inactive' },
              ]}
            />
          </div>

          <Input
            label="Short Description"
            value={form.description}
            onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
          />

          <div className="space-y-1">
            <label htmlFor="community-guidelines-input" className="block text-sm font-medium text-slate-700">
              Community Guidelines
            </label>
            <textarea
              id="community-guidelines-input"
              rows={4}
              value={form.guidelines}
              onChange={(e) => setForm((p) => ({ ...p, guidelines: e.target.value }))}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-700">
            {[
              ['pinnedGuidelines', 'Pin guidelines at top of feed'],
              ['allowStudentPosts', 'Allow students to create posts'],
              ['allowComments', 'Allow comments on posts'],
              ['allowReplies', 'Allow replies inside comment threads'],
              ['allowReactions', 'Allow reactions (Like/Helpful/Celebrate)'],
              ['allowAttachments', 'Allow file & resource attachments'],
              ['allowParentReadOnly', 'Allow linked parent read-only feed'],
            ].map(([key, label]) => (
              <label key={key} className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={Boolean(form[key])}
                  onChange={(e) => setForm((p) => ({ ...p, [key]: e.target.checked }))}
                  className="rounded border-slate-300 text-primary-600 focus:ring-primary-500"
                />
                {label}
              </label>
            ))}
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="w-44">
              <Input
                label="Max Pinned Posts"
                type="number"
                min={1}
                max={10}
                value={form.maxPinnedPosts}
                onChange={(e) => setForm((p) => ({ ...p, maxPinnedPosts: e.target.value }))}
              />
            </div>

            <Button type="submit" size="sm" variant="primary" disabled={saving}>
              <Save className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              {saving ? 'Saving Settings...' : 'Save Rules & Settings'}
            </Button>
          </div>
        </form>
      </Card.Body>
    </Card>
  );
};

export default CommunitySettingsPanel;
