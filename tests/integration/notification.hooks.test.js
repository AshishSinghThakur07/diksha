// tests/integration/notification.hooks.test.js
// Module 25 Sprint 04 — Automated Domain Hooks to Notification Dispatch Integration Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Batch = src('models/Batch');
const Student = src('models/Student');
const Parent = src('models/Parent');
const StudentGuardian = src('models/StudentGuardian');
const User = src('models/User');
const Notification = src('models/Notification');
const NotificationPreference = src('models/NotificationPreference');
const PushSubscription = src('models/PushSubscription');
const Announcement = src('models/Announcement');

const { onAnnouncementPublished } = src('services/announcementHooks.service');
const { onStudyMaterialPublished } = src('services/studyMaterialHooks.service');
const {
  onAssignmentPublished,
  onAssignmentSubmitted,
  onAssignmentEvaluated,
  onAssignmentResubmissionRequested,
} = src('services/assignmentHooks.service');

const { initNotificationHooks } = src('services/notificationDispatcher.service');

let w;
let studentDoc;
let parentDoc;
let batchDoc;
let cleanupHooks;

describe('Module 25 Sprint 04 — Notification Automated Event Hooks Integration', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Batch,
      Student,
      Parent,
      StudentGuardian,
      User,
      Notification,
      NotificationPreference,
      PushSubscription,
      Announcement
    );
    cleanupHooks = initNotificationHooks();
  });

  after(async () => {
    if (typeof cleanupHooks === 'function') cleanupHooks();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    // Setup Student & linked User
    studentDoc = await Student.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      admissionNumber: 'ADM-2501',
      firstName: 'Rahul',
      email: 'rahul@test.local',
    });
    await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: studentDoc._id } });

    // Setup Parent & linked User
    parentDoc = await Parent.create({
      instituteId: w.A._id,
      firstName: 'Suresh',
      lastName: 'Kumar',
      email: 'suresh@test.local',
      linkedUserId: w.parentA1._id,
      status: 'active',
    });

    // Link Parent to Student
    await StudentGuardian.create({
      instituteId: w.A._id,
      studentId: studentDoc._id,
      parentId: parentDoc._id,
      relationshipType: 'FATHER',
      isPrimary: true,
      status: 'active',
    });

    // Setup Batch with student
    batchDoc = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Batch Beta 25',
      batchCode: 'BETA-25',
      students: [{ studentId: studentDoc._id }],
      tutors: [{ tutorId: w.tutorA1._id }],
      createdBy: w.ownerA._id,
    });
  });

  it('automatically dispatches in-app notifications on assignment, material, and announcement lifecycle hooks', async () => {
    // 1. Assignment Published -> student + parent notified
    await onAssignmentPublished({
      instituteId: w.A._id,
      _id: '507f1f77bcf86cd799439011',
      title: 'Thermodynamics Homework',
      dueAt: new Date(Date.now() + 86400000),
      batchIds: [batchDoc._id],
    });

    const notifsAfterAsg = await Notification.find({
      category: 'assignment',
    }).byTenant(w.A._id);

    assert.equal(notifsAfterAsg.length, 2); // 1 for student, 1 for parent
    const studentNotif = notifsAfterAsg.find((n) => String(n.recipientUserId) === String(w.studentA1._id));
    const parentNotif = notifsAfterAsg.find((n) => String(n.recipientUserId) === String(w.parentA1._id));
    assert.ok(studentNotif);
    assert.ok(parentNotif);
    assert.match(studentNotif.title, /Thermodynamics Homework/);

    // 2. Assignment Submitted -> teacher notified
    await onAssignmentSubmitted({
      assignment: {
        _id: '507f1f77bcf86cd799439011',
        instituteId: w.A._id,
        title: 'Thermodynamics Homework',
        createdBy: w.tutorA1._id,
      },
      submission: {
        _id: '507f1f77bcf86cd799439022',
        studentId: studentDoc._id,
        submittedByUserId: w.studentA1._id,
        attemptNumber: 1,
        isLate: false,
        submittedAt: new Date(),
      },
    });

    const teacherNotifs = await Notification.find({
      recipientUserId: w.tutorA1._id,
    }).byTenant(w.A._id);
    assert.equal(teacherNotifs.length, 1);
    assert.match(teacherNotifs[0].title, /Submission Received/);

    // 3. Assignment Evaluated -> student + parent notified
    await onAssignmentEvaluated({
      assignment: {
        _id: '507f1f77bcf86cd799439011',
        instituteId: w.A._id,
        title: 'Thermodynamics Homework',
        maximumMarks: 100,
      },
      submission: {
        _id: '507f1f77bcf86cd799439022',
        studentId: studentDoc._id,
        submittedByUserId: w.studentA1._id,
        marksAwarded: 88,
        evaluatedAt: new Date(),
      },
    });

    const evaluatedNotifs = await Notification.find({
      title: /Assignment Evaluated/,
    }).byTenant(w.A._id);
    assert.equal(evaluatedNotifs.length, 2); // student + parent

    // 4. Assignment Resubmission Requested -> urgent student notice
    await onAssignmentResubmissionRequested({
      assignment: {
        _id: '507f1f77bcf86cd799439011',
        instituteId: w.A._id,
        title: 'Thermodynamics Homework',
      },
      submission: {
        _id: '507f1f77bcf86cd799439022',
        studentId: studentDoc._id,
        submittedByUserId: w.studentA1._id,
        resubmissionReason: 'Diagram missing in question 3.',
      },
    });

    const resubNotifs = await Notification.find({
      title: /Resubmission Requested/,
    }).byTenant(w.A._id);
    assert.equal(resubNotifs.length, 1);
    assert.equal(resubNotifs[0].priority, 'urgent');

    // 5. Study Material Published -> student + parent notified (parentVisible: true)
    await onStudyMaterialPublished({
      instituteId: w.A._id,
      _id: '507f1f77bcf86cd799439033',
      title: 'Organic Chemistry Guide',
      category: 'notes',
      batchIds: [batchDoc._id],
      parentVisible: true,
    });

    const materialNotifs = await Notification.find({
      category: 'study_material',
    }).byTenant(w.A._id);
    assert.equal(materialNotifs.length, 2); // student + parent

    // 6. Announcement Published -> broadcast to active users
    const annDoc = await Announcement.create({
      instituteId: w.A._id,
      title: 'Annual Sports Day',
      content: 'Sports day will be celebrated this Saturday.',
      audienceType: 'institute',
      status: 'published',
      publishedAt: new Date(),
      createdBy: w.ownerA._id,
    });

    await onAnnouncementPublished(annDoc);

    const annNotifs = await Notification.find({
      category: 'announcement',
    }).byTenant(w.A._id);
    assert.ok(annNotifs.length >= 2); // student, parent, tutor, etc.
  });
});
