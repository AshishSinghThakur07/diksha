// client/src/components/studyMaterials/StudyMaterialCategoriesModal.jsx
import React, { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Button } from '../ui';
import { Input } from '../forms';
import { Alert, Modal } from '../feedback';

export const StudyMaterialCategoriesModal = ({
  isOpen,
  onClose,
  categories = [],
  onSave,
  saving = false,
  error = null,
}) => {
  const [items, setItems] = useState(categories);
  const [draftName, setDraftName] = useState('');

  useEffect(() => {
    if (isOpen) {
      setItems(categories);
      setDraftName('');
    }
  }, [isOpen, categories]);

  const addItem = () => {
    const clean = draftName.trim();
    if (clean.length < 2) return;
    if (!items.includes(clean)) setItems((prev) => [...prev, clean]);
    setDraftName('');
  };

  const removeItem = (name) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((item) => item !== name));
  };

  return (
    <Modal isOpen={isOpen} onClose={() => !saving && onClose()} title="Configure Study Material Categories" size="md">
      <div className="space-y-4">
        {error && <Alert variant="error">{error}</Alert>}

        <div className="flex items-end gap-2">
          <div className="flex-1">
            <Input
              label="New Category Name"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              placeholder="e.g. Formula Sheets"
            />
          </div>
          <Button type="button" variant="secondary" onClick={addItem} disabled={draftName.trim().length < 2}>
            <Plus className="h-4 w-4 mr-1" />
            Add
          </Button>
        </div>

        <div className="flex flex-wrap gap-2">
          {items.map((cat) => (
            <span
              key={cat}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-800"
            >
              {cat}
              <button
                type="button"
                onClick={() => removeItem(cat)}
                disabled={items.length <= 1}
                className="text-slate-400 hover:text-rose-600 disabled:opacity-40"
                aria-label={`Remove ${cat}`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="button" variant="primary" onClick={() => onSave(items)} disabled={saving || items.length === 0}>
            {saving ? 'Saving…' : 'Save Categories'}
          </Button>
        </div>
      </div>
    </Modal>
  );
};

export default StudyMaterialCategoriesModal;
