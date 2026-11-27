// tests/unit/notification.client-presentation.test.js
// Module 25 Sprint 06 — Client Presentation Helpers & Zod Validation Tests.

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');

let pres;

describe('Module 25 Sprint 06 — Client Notification Presentation & Zod Schemas', () => {
  before(async () => {
    pres = await import(pathToFileURL(path.resolve(__dirname, '../../client/src/utils/notificationPresentation.js')).href);
  });

  it('provides category badges, priority styles, relative timestamps, and validates client Zod forms', () => {
    // 1. Meta badge helpers
    assert.equal(pres.getCategoryMeta('assignment').label, 'Assignment');
    assert.match(pres.getCategoryMeta('assignment').tone, /bg-indigo-100/);
    assert.equal(pres.getCategoryMeta('unknown').label, 'unknown');

    assert.equal(pres.getPriorityMeta('urgent').label, 'Urgent');
    assert.match(pres.getPriorityMeta('urgent').tone, /text-rose-600/);

    // 2. Relative time formatting
    assert.equal(pres.formatRelativeTime(null), '');
    assert.equal(pres.formatRelativeTime(new Date()), 'Just now');
    assert.equal(pres.formatRelativeTime(new Date(Date.now() - 5 * 60 * 1000)), '5m ago');
    assert.equal(pres.formatRelativeTime(new Date(Date.now() - 3 * 3600 * 1000)), '3h ago');
    assert.equal(pres.formatRelativeTime(new Date(Date.now() - 25 * 3600 * 1000)), 'Yesterday');

    // 3. Preferences Form Zod schema
    const validPref = pres.preferencesFormSchema.safeParse({
      channels: { inApp: true, push: false, email: true },
      categories: { announcement: true, assignment: true, study_material: false, attendance: true, system: true },
      quietHours: { enabled: true, start: '22:30', end: '06:30', timezone: 'Asia/Kolkata' },
    });
    assert.equal(validPref.success, true);

    const invalidPrefTime = pres.preferencesFormSchema.safeParse({
      channels: { inApp: true, push: true, email: true },
      categories: { announcement: true, assignment: true, study_material: true, attendance: true, system: true },
      quietHours: { enabled: true, start: '25:99', end: '06:30', timezone: 'Asia/Kolkata' },
    });
    assert.equal(invalidPrefTime.success, false);

    // 4. Broadcast Form Zod schema
    const validBroadcast = pres.broadcastFormSchema.safeParse({
      title: 'Lab Class Postponed',
      message: 'The physics practical session will be held on Thursday instead.',
      category: 'announcement',
      priority: 'normal',
      link: '/dashboard/timetables',
    });
    assert.equal(validBroadcast.success, true);

    const invalidBroadcast = pres.broadcastFormSchema.safeParse({
      title: 'Hi', // too short (< 3)
      message: 'No', // too short (< 5)
    });
    assert.equal(invalidBroadcast.success, false);
  });
});
