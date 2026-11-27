// client/src/components/notifications/NotificationPreferencesModal.jsx
// User notification channel, category, and quiet-hours preference settings (Module 25).

import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Modal } from '../feedback/Modal';
import {
  getNotificationPreferences,
  updateNotificationPreferences,
  subscribeToPush,
} from '../../services/notificationService';

export const NotificationPreferencesModal = ({ isOpen, onClose }) => {
  const queryClient = useQueryClient();
  const [preferences, setPreferences] = useState(null);
  const [pushStatus, setPushStatus] = useState('default');
  const [saveSuccess, setSaveSuccess] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['notifications', 'preferences'],
    queryFn: getNotificationPreferences,
    enabled: isOpen,
  });

  useEffect(() => {
    if (data) {
      setPreferences(data);
    }
  }, [data]);

  useEffect(() => {
    if ('Notification' in window) {
      setPushStatus(Notification.permission);
    }
  }, [isOpen]);

  const updateMutation = useMutation({
    mutationFn: (updated) => updateNotificationPreferences(updated),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications', 'preferences'] });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2500);
    },
  });

  const handleToggleChannel = (channelKey) => {
    if (!preferences) return;
    setPreferences({
      ...preferences,
      channels: {
        ...preferences.channels,
        [channelKey]: !preferences.channels?.[channelKey],
      },
    });
  };

  const handleToggleCategory = (catKey) => {
    if (!preferences) return;
    setPreferences({
      ...preferences,
      categories: {
        ...preferences.categories,
        [catKey]: !preferences.categories?.[catKey],
      },
    });
  };

  const handleToggleQuietHours = () => {
    if (!preferences) return;
    setPreferences({
      ...preferences,
      quietHours: {
        ...preferences.quietHours,
        enabled: !preferences.quietHours?.enabled,
      },
    });
  };

  const handleTimeChange = (key, val) => {
    if (!preferences) return;
    setPreferences({
      ...preferences,
      quietHours: {
        ...preferences.quietHours,
        [key]: val,
      },
    });
  };

  const handleRequestPushPermission = async () => {
    if (!('Notification' in window) || !('serviceWorker' in navigator)) {
      console.warn('Push notifications are not supported in this browser.');
      return;
    }

    try {
      const permission = await Notification.requestPermission();
      setPushStatus(permission);

      if (permission === 'granted') {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          // Simulated test/dev key
          applicationServerKey: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
        }).catch(() => null);

        if (sub) {
          const rawSub = sub.toJSON();
          await subscribeToPush({
            endpoint: sub.endpoint,
            keys: {
              p256dh: rawSub.keys?.p256dh || 'test-p256dh',
              auth: rawSub.keys?.auth || 'test-auth',
            },
            userAgent: navigator.userAgent,
          });
        }
      }
    } catch (err) {
      console.warn('Push registration error:', err.message);
    }
  };

  const handleSave = () => {
    if (!preferences) return;
    updateMutation.mutate({
      channels: preferences.channels,
      categories: preferences.categories,
      quietHours: preferences.quietHours,
    });
  };

  if (!isOpen) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Notification Preferences" size="lg">
      {isLoading || !preferences ? (
        <div className="py-12 text-center text-sm text-slate-500">Loading settings...</div>
      ) : (
        <div className="space-y-6 max-h-[70vh] overflow-y-auto pr-1">
          {/* Channel delivery toggles */}
          <div>
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-3">
              Delivery Channels
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="flex items-center justify-between p-3 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
                <span className="text-xs font-semibold text-slate-700">In-App Alerts</span>
                <input
                  type="checkbox"
                  checked={preferences.channels?.inApp ?? true}
                  onChange={() => handleToggleChannel('inApp')}
                  className="rounded text-primary-600 focus:ring-primary-500"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
                <span className="text-xs font-semibold text-slate-700">Web Push</span>
                <input
                  type="checkbox"
                  checked={preferences.channels?.push ?? true}
                  onChange={() => handleToggleChannel('push')}
                  className="rounded text-primary-600 focus:ring-primary-500"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
                <span className="text-xs font-semibold text-slate-700">Email Digest</span>
                <input
                  type="checkbox"
                  checked={preferences.channels?.email ?? true}
                  onChange={() => handleToggleChannel('email')}
                  className="rounded text-primary-600 focus:ring-primary-500"
                />
              </label>
            </div>

            {/* Browser push permission helper */}
            <div className="mt-3 p-3 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-between flex-wrap gap-2">
              <div>
                <p className="text-xs font-semibold text-slate-800">Browser Push Status: {pushStatus}</p>
                <p className="text-[11px] text-slate-500">Enable device push to receive alerts when offline.</p>
              </div>
              {pushStatus !== 'granted' && (
                <button
                  type="button"
                  onClick={handleRequestPushPermission}
                  className="px-3 py-1.5 rounded-md bg-primary-600 text-white text-xs font-semibold hover:bg-primary-700 transition-colors"
                >
                  Enable Browser Push
                </button>
              )}
            </div>
          </div>

          {/* Category Preferences */}
          <div>
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-3">
              Categories
            </h4>
            <div className="space-y-2">
              {[
                { key: 'announcement', label: 'Announcements & Circulars', desc: 'Institute and branch notices' },
                { key: 'assignment', label: 'Assignments & Homework', desc: 'New tasks, deadlines and graded feedback' },
                { key: 'study_material', label: 'Study Materials', desc: 'Newly published chapter guides and notes' },
                { key: 'attendance', label: 'Attendance Reports', desc: 'Daily attendance and absence alerts' },
                { key: 'system', label: 'System & Security', desc: 'Account and institute operational notices' },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-center justify-between p-3 rounded-lg border border-slate-200/80 hover:bg-slate-50 cursor-pointer"
                >
                  <div>
                    <p className="text-xs font-semibold text-slate-800">{item.label}</p>
                    <p className="text-[11px] text-slate-500">{item.desc}</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={preferences.categories?.[item.key] ?? true}
                    onChange={() => handleToggleCategory(item.key)}
                    className="rounded text-primary-600 focus:ring-primary-500"
                  />
                </label>
              ))}
            </div>
          </div>

          {/* Quiet Hours */}
          <div className="pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Quiet Hours</h4>
                <p className="text-[11px] text-slate-500">Mute non-urgent notifications during nighttime.</p>
              </div>
              <input
                type="checkbox"
                checked={preferences.quietHours?.enabled ?? false}
                onChange={handleToggleQuietHours}
                className="rounded text-primary-600 focus:ring-primary-500"
              />
            </div>

            {preferences.quietHours?.enabled && (
              <div className="grid grid-cols-2 gap-3 mt-3 p-3 bg-slate-50 rounded-lg border border-slate-200">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Start Time (24h)</label>
                  <input
                    type="time"
                    value={preferences.quietHours?.start || '22:00'}
                    onChange={(e) => handleTimeChange('start', e.target.value)}
                    className="w-full text-xs p-2 rounded border border-slate-300 focus:ring-1 focus:ring-primary-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">End Time (24h)</label>
                  <input
                    type="time"
                    value={preferences.quietHours?.end || '07:00'}
                    onChange={(e) => handleTimeChange('end', e.target.value)}
                    className="w-full text-xs p-2 rounded border border-slate-300 focus:ring-1 focus:ring-primary-500"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Action buttons */}
          <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
            {saveSuccess ? (
              <span className="text-xs font-semibold text-emerald-600">Preferences saved successfully!</span>
            ) : <span />}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={updateMutation.isPending}
                className="px-4 py-2 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-xs font-semibold disabled:opacity-50 transition-colors"
              >
                {updateMutation.isPending ? 'Saving...' : 'Save Preferences'}
              </button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
};
