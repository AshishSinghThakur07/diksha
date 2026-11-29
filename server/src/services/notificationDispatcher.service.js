// server/src/services/notificationDispatcher.service.js
// Automated event hook subscriptions and audience resolution for Module 25.

const Batch = require('../models/Batch');
const StudentGuardian = require('../models/StudentGuardian');
const Parent = require('../models/Parent');
const User = require('../models/User');
const Announcement = require('../models/Announcement');
const Notification = require('../models/Notification');
const notificationService = require('./notification.service');
const { registerAnnouncementHook } = require('./announcementHooks.service');
const { registerStudyMaterialHook } = require('./studyMaterialHooks.service');
const { registerAssignmentHook } = require('./assignmentHooks.service');
const { registerAssessmentHook } = require('./assessmentHooks.service');
const { registerQuizHook } = require('./quizHooks.service');
const { registerResultHook } = require('./results/resultHooks.service');

/**
 * Resolves student User IDs and linked parent User IDs for given batch IDs.
 */
const resolveRecipientsForBatches = async (instituteId, batchIds = [], options = {}) => {
  const { includeStudents = true, includeParents = true } = options;
  if (!Array.isArray(batchIds) || batchIds.length === 0) {
    return { studentUserIds: [], parentUserIds: [] };
  }

  // 1. Fetch batches to get enrolled student record IDs
  const batches = await Batch.find({ _id: { $in: batchIds } })
    .byTenant(instituteId)
    .select('students.studentId')
    .lean();

  const studentRecordIdSet = new Set();
  for (const b of batches) {
    if (Array.isArray(b.students)) {
      for (const s of b.students) {
        if (s.studentId) studentRecordIdSet.add(String(s.studentId));
      }
    }
  }

  const studentRecordIds = [...studentRecordIdSet];
  if (studentRecordIds.length === 0) {
    return { studentUserIds: [], parentUserIds: [] };
  }

  let studentUserIds = [];
  let parentUserIds = [];

  // 2. Resolve student User accounts
  if (includeStudents) {
    const studentUsers = await User.find({
      instituteId,
      linkedStudentId: { $in: studentRecordIds },
      status: 'active',
    })
      .select('_id')
      .lean();
    studentUserIds = studentUsers.map((u) => String(u._id));
  }

  // 3. Resolve parent User accounts via StudentGuardian links
  if (includeParents) {
    const guardians = await StudentGuardian.find({
      studentId: { $in: studentRecordIds },
      status: 'active',
    })
      .byTenant(instituteId)
      .select('parentId')
      .lean();

    const parentRecordIds = [...new Set(guardians.map((g) => String(g.parentId)).filter(Boolean))];
    if (parentRecordIds.length > 0) {
      const parents = await Parent.find({
        _id: { $in: parentRecordIds },
        status: 'active',
        linkedUserId: { $ne: null },
      })
        .byTenant(instituteId)
        .select('linkedUserId')
        .lean();
      parentUserIds = [...new Set(parents.map((p) => String(p.linkedUserId)).filter(Boolean))];
    }
  }

  return { studentUserIds, parentUserIds };
};

/**
 * Handles Announcement publication domain event.
 */
const handleAnnouncementPublished = async (payload) => {
  const { instituteId, announcementId } = payload;
  const announcement = await Announcement.findById(announcementId)
    .byTenant(instituteId)
    .lean();

  if (!announcement) return;

  const recipientUserSet = new Set();

  if (announcement.audienceType === 'batches' && Array.isArray(announcement.targetBatchIds)) {
    const { studentUserIds, parentUserIds } = await resolveRecipientsForBatches(
      instituteId,
      announcement.targetBatchIds
    );
    for (const uid of studentUserIds) recipientUserSet.add(uid);
    for (const uid of parentUserIds) recipientUserSet.add(uid);
  } else {
    // Institute or branch broadcast — target active users in tenant
    const query = { instituteId, status: 'active' };
    if (Array.isArray(announcement.targetRoles) && announcement.targetRoles.length > 0) {
      query.role = { $in: announcement.targetRoles };
    }
    const users = await User.find(query).select('_id').lean();
    for (const u of users) recipientUserSet.add(String(u._id));
  }

  const recipientUserIds = [...recipientUserSet];
  for (const uid of recipientUserIds) {
    await notificationService.createNotification(instituteId, {
      recipientUserId: uid,
      category: Notification.NOTIFICATION_CATEGORY.ANNOUNCEMENT,
      title: `Announcement: ${announcement.title}`,
      message: announcement.content ? announcement.content.slice(0, 300) : 'New announcement posted.',
      priority: announcement.priority === 'urgent' ? Notification.NOTIFICATION_PRIORITY.URGENT : Notification.NOTIFICATION_PRIORITY.NORMAL,
      link: '/dashboard/announcements',
      metadata: { announcementId: String(announcement._id) },
      clientRequestId: `announcement-${announcement._id}-${uid}`,
    });
  }
};

/**
 * Handles Study Material publication domain event.
 */
const handleStudyMaterialPublished = async (payload) => {
  const { instituteId, materialId, title, category, batchIds = [], parentVisible } = payload;

  const { studentUserIds, parentUserIds } = await resolveRecipientsForBatches(
    instituteId,
    batchIds,
    { includeStudents: true, includeParents: Boolean(parentVisible) }
  );

  const recipientUserIds = [...new Set([...studentUserIds, ...parentUserIds])];

  for (const uid of recipientUserIds) {
    await notificationService.createNotification(instituteId, {
      recipientUserId: uid,
      category: Notification.NOTIFICATION_CATEGORY.STUDY_MATERIAL,
      title: `New Study Material: ${title}`,
      message: `A new ${category || 'study'} resource has been published.`,
      priority: Notification.NOTIFICATION_PRIORITY.NORMAL,
      link: `/dashboard/learn/materials/${materialId}`,
      metadata: { materialId: String(materialId) },
      clientRequestId: `material-${materialId}-${uid}`,
    });
  }
};

/**
 * Handles Assignment publication domain event.
 */
const handleAssignmentPublished = async (payload) => {
  const { instituteId, assignmentId, title, dueAt, batchIds = [] } = payload;

  const { studentUserIds, parentUserIds } = await resolveRecipientsForBatches(
    instituteId,
    batchIds,
    { includeStudents: true, includeParents: true }
  );

  const recipientUserIds = [...new Set([...studentUserIds, ...parentUserIds])];
  const dueStr = dueAt ? new Date(dueAt).toLocaleDateString() : 'No deadline';

  for (const uid of recipientUserIds) {
    await notificationService.createNotification(instituteId, {
      recipientUserId: uid,
      category: Notification.NOTIFICATION_CATEGORY.ASSIGNMENT,
      title: `New Assignment: ${title}`,
      message: `A new assignment has been assigned. Due: ${dueStr}.`,
      priority: Notification.NOTIFICATION_PRIORITY.NORMAL,
      link: '/dashboard/assignments',
      metadata: { assignmentId: String(assignmentId) },
      clientRequestId: `assignment-${assignmentId}-${uid}`,
    });
  }
};

/**
 * Handles Assignment submitted domain event.
 */
const handleAssignmentSubmitted = async (payload) => {
  const { instituteId, assignmentId, assignmentTitle, teacherUserId, attemptNumber, isLate } = payload;
  if (!teacherUserId) return;

  await notificationService.createNotification(instituteId, {
    recipientUserId: teacherUserId,
    category: Notification.NOTIFICATION_CATEGORY.ASSIGNMENT,
    title: `Submission Received: ${assignmentTitle}`,
    message: `Attempt #${attemptNumber} submitted${isLate ? ' (Late)' : ''}.`,
    priority: Notification.NOTIFICATION_PRIORITY.NORMAL,
    link: '/dashboard/assignments',
    metadata: { assignmentId: String(assignmentId) },
  });
};

/**
 * Handles Assignment evaluated domain event.
 */
const handleAssignmentEvaluated = async (payload) => {
  const { instituteId, assignmentId, assignmentTitle, studentId, submittedByUserId, marksAwarded, maximumMarks } = payload;

  const recipientUserSet = new Set();
  if (submittedByUserId) recipientUserSet.add(String(submittedByUserId));

  // Also notify student's linked parents
  if (studentId) {
    const guardians = await StudentGuardian.find({ studentId, status: 'active' })
      .byTenant(instituteId)
      .select('parentId')
      .lean();
    const parentIds = guardians.map((g) => String(g.parentId)).filter(Boolean);
    if (parentIds.length > 0) {
      const parents = await Parent.find({
        _id: { $in: parentIds },
        status: 'active',
        linkedUserId: { $ne: null },
      })
        .byTenant(instituteId)
        .select('linkedUserId')
        .lean();
      for (const p of parents) {
        if (p.linkedUserId) recipientUserSet.add(String(p.linkedUserId));
      }
    }
  }

  for (const uid of recipientUserSet) {
    await notificationService.createNotification(instituteId, {
      recipientUserId: uid,
      category: Notification.NOTIFICATION_CATEGORY.ASSIGNMENT,
      title: `Assignment Evaluated: ${assignmentTitle}`,
      message: `Score awarded: ${marksAwarded} / ${maximumMarks}.`,
      priority: Notification.NOTIFICATION_PRIORITY.NORMAL,
      link: '/dashboard/assignments',
      metadata: { assignmentId: String(assignmentId) },
    });
  }
};

/**
 * Handles Assignment resubmission requested domain event.
 */
const handleAssignmentResubmissionRequested = async (payload) => {
  const { instituteId, assignmentId, assignmentTitle, submittedByUserId, reason } = payload;
  if (!submittedByUserId) return;

  await notificationService.createNotification(instituteId, {
    recipientUserId: submittedByUserId,
    category: Notification.NOTIFICATION_CATEGORY.ASSIGNMENT,
    title: `Resubmission Requested: ${assignmentTitle}`,
    message: `Teacher feedback: ${reason || 'Please review and resubmit your assignment.'}`,
    priority: Notification.NOTIFICATION_PRIORITY.URGENT,
    link: '/dashboard/assignments',
    metadata: { assignmentId: String(assignmentId) },
  });
};

/**
 * Handles Assessment publication domain event (Module 29).
 */
const handleAssessmentPublished = async (payload) => {
  const { instituteId, assessmentId, title, assessmentType, durationMinutes, totalMarks, visibility, batchIds = [] } = payload;

  let recipientUserIds = [];
  if (batchIds.length > 0) {
    const { studentUserIds, parentUserIds } = await resolveRecipientsForBatches(instituteId, batchIds, {
      includeStudents: true,
      includeParents: true,
    });
    recipientUserIds = [...new Set([...studentUserIds, ...parentUserIds])];
  } else if (visibility === 'institute_wide') {
    const users = await User.find({
      instituteId,
      role: { $in: ['student', 'parent'] },
      status: 'active',
    })
      .select('_id')
      .lean();
    recipientUserIds = users.map((u) => String(u._id));
  }

  for (const uid of recipientUserIds) {
    await notificationService.createNotification(instituteId, {
      recipientUserId: uid,
      category: Notification.NOTIFICATION_CATEGORY.ASSESSMENT,
      title: `New Assessment Published: ${title}`,
      message: `${assessmentType || 'Assessment'} (${durationMinutes} min, ${totalMarks} marks) is now available.`,
      priority: Notification.NOTIFICATION_PRIORITY.NORMAL,
      link: '/dashboard/assessments',
      metadata: { assessmentId: String(assessmentId) },
      clientRequestId: `assessment-${assessmentId}-${uid}`,
    });
  }
};

/**
 * Handles Quiz publication domain event (Module 32).
 */
const handleQuizPublished = async (payload) => {
  const { instituteId, quizId, title, quizType, durationMinutes, totalMarks, visibility, batchIds = [] } = payload;

  let recipientUserIds = [];
  if (batchIds.length > 0) {
    const { studentUserIds } = await resolveRecipientsForBatches(instituteId, batchIds, {
      includeStudents: true,
      includeParents: false,
    });
    recipientUserIds = [...new Set(studentUserIds)];
  } else if (visibility === 'institute_wide') {
    const users = await User.find({
      instituteId,
      role: 'student',
      status: 'active',
    })
      .select('_id')
      .lean();
    recipientUserIds = users.map((u) => String(u._id));
  }

  const timeLabel = durationMinutes ? `${durationMinutes} min` : 'Untimed';
  for (const uid of recipientUserIds) {
    await notificationService.createNotification(instituteId, {
      recipientUserId: uid,
      category: Notification.NOTIFICATION_CATEGORY.ASSESSMENT,
      title: `New Quiz Published: ${title}`,
      message: `${quizType || 'Quiz'} (${timeLabel}, ${totalMarks} marks) is now ready.`,
      priority: Notification.NOTIFICATION_PRIORITY.NORMAL,
      link: '/dashboard/quizzes',
      metadata: { quizId: String(quizId) },
      clientRequestId: `quiz-${quizId}-${uid}`,
    });
  }
};

const resolveStudentAndParentUserIds = async (instituteId, studentId) => {
  const recipients = new Set();
  if (!studentId) return [];

  const studentUser = await User.findOne({
    instituteId,
    linkedStudentId: studentId,
    status: 'active',
  })
    .select('_id')
    .lean();
  if (studentUser?._id) recipients.add(String(studentUser._id));

  const guardians = await StudentGuardian.find({ studentId, status: 'active' })
    .byTenant(instituteId)
    .select('parentId')
    .lean();
  const parentIds = guardians.map((g) => g.parentId).filter(Boolean);
  if (parentIds.length > 0) {
    const parents = await Parent.find({
      _id: { $in: parentIds },
      status: 'active',
      linkedUserId: { $ne: null },
    })
      .byTenant(instituteId)
      .select('linkedUserId')
      .lean();
    for (const p of parents) {
      if (p.linkedUserId) recipients.add(String(p.linkedUserId));
    }
  }
  return [...recipients];
};

/**
 * Handles Result publication domain event (Module 33).
 */
const handleResultPublished = async (payload) => {
  const { instituteId, resultId, studentId, title, obtainedMarks, maximumMarks, percentage, grade, version } = payload;
  const recipientUserIds = await resolveStudentAndParentUserIds(instituteId, studentId);

  for (const uid of recipientUserIds) {
    await notificationService.createNotification(instituteId, {
      recipientUserId: uid,
      category: Notification.NOTIFICATION_CATEGORY.ASSESSMENT,
      title: `Result Published: ${title}`,
      message: `Official score: ${obtainedMarks}/${maximumMarks} (${percentage}%${grade ? `, Grade ${grade}` : ''}).`,
      priority: Notification.NOTIFICATION_PRIORITY.NORMAL,
      link: '/dashboard/results',
      metadata: { resultId: String(resultId) },
      clientRequestId: `result-pub-${resultId}-${version || 1}-${uid}`,
    });
  }
};

/**
 * Handles Result correction domain event (Module 33).
 */
const handleResultCorrected = async (payload) => {
  const { instituteId, resultId, studentId, title, obtainedMarks, maximumMarks, percentage, grade, version } = payload;
  const recipientUserIds = await resolveStudentAndParentUserIds(instituteId, studentId);

  for (const uid of recipientUserIds) {
    await notificationService.createNotification(instituteId, {
      recipientUserId: uid,
      category: Notification.NOTIFICATION_CATEGORY.ASSESSMENT,
      title: `Result Amended: ${title}`,
      message: `Updated official score: ${obtainedMarks}/${maximumMarks} (${percentage}%${grade ? `, Grade ${grade}` : ''}).`,
      priority: Notification.NOTIFICATION_PRIORITY.NORMAL,
      link: '/dashboard/results',
      metadata: { resultId: String(resultId) },
      clientRequestId: `result-corr-${resultId}-${version || 1}-${uid}`,
    });
  }
};

/**
 * Registers all domain event hook listeners.
 */
const initNotificationHooks = () => {
  const unsubs = [
    registerAnnouncementHook('published', handleAnnouncementPublished),
    registerStudyMaterialHook('published', handleStudyMaterialPublished),
    registerAssignmentHook('published', handleAssignmentPublished),
    registerAssignmentHook('submitted', handleAssignmentSubmitted),
    registerAssignmentHook('evaluated', handleAssignmentEvaluated),
    registerAssignmentHook('resubmission_requested', handleAssignmentResubmissionRequested),
    registerAssessmentHook('published', handleAssessmentPublished),
    registerQuizHook('published', handleQuizPublished),
    registerResultHook('published', handleResultPublished),
    registerResultHook('corrected', handleResultCorrected),
  ];

  return () => {
    for (const un of unsubs) un();
  };
};

module.exports = {
  resolveRecipientsForBatches,
  handleAnnouncementPublished,
  handleStudyMaterialPublished,
  handleAssignmentPublished,
  handleAssignmentSubmitted,
  handleAssignmentEvaluated,
  handleAssignmentResubmissionRequested,
  handleAssessmentPublished,
  handleQuizPublished,
  handleResultPublished,
  handleResultCorrected,
  initNotificationHooks,
};
