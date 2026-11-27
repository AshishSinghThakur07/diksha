// client/src/components/announcements/AttachmentUploader.jsx
import React, { useState } from 'react';
import { Paperclip, Trash2, UploadCloud } from 'lucide-react';
import { formatFileSize, validateClientAttachment } from '../../utils/announcementPresentation';

export const AttachmentUploader = ({
  existingAttachments = [],
  queuedFiles = [],
  onQueueFilesChange,
  onDeleteExistingAttachment,
  disabled = false,
  maxFiles = 10,
  scopeLabel = 'announcement',
}) => {
  const [localError, setLocalError] = useState('');

  const handleFilePick = (e) => {
    setLocalError('');
    const picked = [...(e.target.files || [])];
    e.target.value = '';
    if (!picked.length) return;

    const nextQueued = [...queuedFiles];
    for (const file of picked) {
      if (existingAttachments.length + nextQueued.length >= maxFiles) {
        setLocalError(`Maximum ${maxFiles} attachments are allowed per ${scopeLabel}.`);
        break;
      }
      const err = validateClientAttachment(file);
      if (err) {
        setLocalError(err);
        continue;
      }
      nextQueued.push(file);
    }
    onQueueFilesChange(nextQueued);
  };

  const removeQueued = (idx) => {
    onQueueFilesChange(queuedFiles.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-slate-800">Attachments (Optional)</p>
          <p className="text-xs text-slate-500">PDF, Images, TXT, CSV, DOC/DOCX up to 5 MB each (max {maxFiles} files).</p>
        </div>
        <label
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 ${
            disabled ? 'pointer-events-none opacity-50' : ''
          }`}
        >
          <UploadCloud className="h-3.5 w-3.5" />
          Add File
          <input type="file" multiple className="hidden" onChange={handleFilePick} disabled={disabled} />
        </label>
      </div>

      {localError && <p className="text-xs font-medium text-rose-600">{localError}</p>}

      {(existingAttachments.length > 0 || queuedFiles.length > 0) && (
        <ul className="space-y-1.5">
          {existingAttachments.map((att) => (
            <li
              key={att.attachmentId}
              className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
            >
              <span className="flex items-center gap-2 truncate text-slate-800">
                <Paperclip className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                <span className="truncate font-medium">{att.originalName}</span>
                <span className="text-slate-500">({formatFileSize(att.sizeBytes)})</span>
              </span>
              {onDeleteExistingAttachment && (
                <button
                  type="button"
                  onClick={() => onDeleteExistingAttachment(att.attachmentId)}
                  className="text-rose-600 hover:text-rose-800"
                  aria-label={`Remove ${att.originalName}`}
                  disabled={disabled}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </li>
          ))}

          {queuedFiles.map((file, idx) => (
            <li
              key={`${file.name}-${idx}`}
              className="flex items-center justify-between rounded-md border border-primary-200 bg-primary-50/50 px-3 py-2 text-xs"
            >
              <span className="flex items-center gap-2 truncate text-slate-800">
                <Paperclip className="h-3.5 w-3.5 text-primary-600 shrink-0" />
                <span className="truncate font-medium">{file.name}</span>
                <span className="text-slate-500">({formatFileSize(file.size)} · Ready to upload)</span>
              </span>
              <button
                type="button"
                onClick={() => removeQueued(idx)}
                className="text-rose-600 hover:text-rose-800"
                aria-label={`Remove ${file.name}`}
                disabled={disabled}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default AttachmentUploader;
