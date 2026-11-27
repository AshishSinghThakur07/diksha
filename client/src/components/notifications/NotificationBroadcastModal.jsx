// client/src/components/notifications/NotificationBroadcastModal.jsx
// Modal for staff members to compose and dispatch broadcast notifications (Module 25).

import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Modal } from '../feedback/Modal';
import { sendBroadcastNotification } from '../../services/notificationService';

export const NotificationBroadcastModal = ({ isOpen, onClose, defaultRecipients = [] }) => {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [category, setCategory] = useState('system');
  const [priority, setPriority] = useState('normal');
  const [link, setLink] = useState('');
  const [recipientsInput, setRecipientsInput] = useState(defaultRecipients.join(', '));
  const [errorMsg, setErrorMsg] = useState('');

  const sendMutation = useMutation({
    mutationFn: (payload) => sendBroadcastNotification(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      onClose();
      setTitle('');
      setMessage('');
      setErrorMsg('');
    },
    onError: (err) => {
      setErrorMsg(err.response?.data?.message || err.message || 'Dispatch failed.');
    },
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    setErrorMsg('');

    const recipientIds = recipientsInput
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^[a-f\d]{24}$/i.test(s));

    if (recipientIds.length === 0) {
      setErrorMsg('Enter at least one valid 24-character User ID.');
      return;
    }

    if (!title.trim() || !message.trim()) {
      setErrorMsg('Title and message are required.');
      return;
    }

    sendMutation.mutate({
      recipientUserIds: recipientIds,
      category,
      title: title.trim(),
      message: message.trim(),
      priority,
      link: link.trim() || null,
    });
  };

  if (!isOpen) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Send Notification Alert" size="md">
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
            {errorMsg}
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Recipient User IDs (comma-separated)
          </label>
          <input
            type="text"
            value={recipientsInput}
            onChange={(e) => setRecipientsInput(e.target.value)}
            placeholder="e.g. 507f1f77bcf86cd799439011, 507f1f77bcf86cd799439022"
            className="w-full text-xs p-2 rounded-lg border border-slate-300 focus:ring-1 focus:ring-primary-500 font-mono"
            required
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full text-xs p-2 rounded-lg border border-slate-300 focus:ring-1 focus:ring-primary-500"
            >
              <option value="announcement">Announcement</option>
              <option value="assignment">Assignment</option>
              <option value="study_material">Study Material</option>
              <option value="attendance">Attendance</option>
              <option value="system">System Alert</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Priority</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="w-full text-xs p-2 rounded-lg border border-slate-300 focus:ring-1 focus:ring-primary-500"
            >
              <option value="low">Low</option>
              <option value="normal">Normal</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Title</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Notification subject..."
            maxLength={200}
            className="w-full text-xs p-2 rounded-lg border border-slate-300 focus:ring-1 focus:ring-primary-500"
            required
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Message</label>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Write alert content..."
            rows={4}
            maxLength={2000}
            className="w-full text-xs p-2 rounded-lg border border-slate-300 focus:ring-1 focus:ring-primary-500"
            required
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Action Link (Optional)</label>
          <input
            type="text"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="e.g. /dashboard/assignments"
            maxLength={500}
            className="w-full text-xs p-2 rounded-lg border border-slate-300 focus:ring-1 focus:ring-primary-500"
          />
        </div>

        <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={sendMutation.isPending}
            className="px-4 py-2 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-xs font-semibold disabled:opacity-50 transition-colors"
          >
            {sendMutation.isPending ? 'Sending...' : 'Dispatch Alert'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
