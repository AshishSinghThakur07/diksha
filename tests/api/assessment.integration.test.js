// tests/api/assessment.integration.test.js
// Module 29 Sprint 10 — End-to-End Integration across Question Bank, Mixed Manual+Seeded Assembly,
// Scheduling Transitions, Safe Student Preview, Notifications, Snapshot Preservation & Revision Forking.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const AcademicSession = src('models/AcademicSession');
const Assessment = src('models/Assessment');
const AssessmentQuestion = src('models/AssessmentQuestion');
const Batch = src('models/Batch');
const Course = src('models/Course');
const CourseSubject = src('models/CourseSubject');
const File = src('models/File');
const Notification = src('models/Notification');
const Parent = src('models/Parent');
const Question = src('models/Question');
const QuestionBank = src('models/QuestionBank');
const Student = src('models/Student');
const StudentGuardian = src('models/StudentGuardian');
const Subject = src('models/Subject');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');
const User = src('models/User');
const { reconcileAssessments } = src('jobs/assessmentScheduler');
const { initNotificationHooks } = src('services/notificationDispatcher.service');

let http;
let w;
let unsubHooks;
let sessionA;
let courseA;
let subjectPhy;
let batchA1;
let tutorProfile;
let studentDoc;
let parentDoc;
let diagramFile;

describe('Module 29 Sprint 10 — End-to-End Assessment Builder Integration', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      AcademicSession,
      Assessment,
      AssessmentQuestion,
      Batch,
      Course,
      CourseSubject,
      File,
      Notification,
      Parent,
      Question,
      QuestionBank,
      Student,
      StudentGuardian,
      Subject,
      Tutor,
      TutorBranchAssignment,
      User
    );
    unsubHooks = initNotificationHooks();
    http = await api.start();
  });

  after(async () => {
    if (unsubHooks) unsubHooks();
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    [sessionA, courseA, subjectPhy, tutorProfile, studentDoc, parentDoc, diagramFile] = await Promise.all([
      AcademicSession.create({
        instituteId: w.A._id,
        name: '2026-27',
        sessionCode: '26-27',
        startDate: new Date('2026-04-01'),
        endDate: new Date('2027-03-31'),
        status: 'active',
        isCurrent: true,
        createdBy: w.ownerA._id,
      }),
      Course.create({ instituteId: w.A._id, name: 'JEE Advanced', courseCode: 'JEEA', createdBy: w.ownerA._id }),
      Subject.create({ instituteId: w.A._id, name: 'Physics', subjectCode: 'PHY', createdBy: w.ownerA._id }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-2910',
        firstName: 'Vikram',
        lastName: 'Sethi',
        email: 'vikram2910@test.local',
        linkedUserId: w.tutorA1._id,
        status: 'active',
      }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-2910',
        firstName: 'Riya',
        lastName: 'Mehta',
        email: 'riya2910@test.local',
        phone: '9876543990',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      Parent.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        firstName: 'Arjun',
        lastName: 'Mehta',
        email: 'arjun2910@test.local',
        phone: '9876543991',
        linkedUserId: w.parentA1._id,
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      File.create({
        instituteId: w.A._id,
        originalName: 'wave.png',
        storedName: 'wave-2910.png',
        storageKey: 'test/wave-2910.png',
        publicId: 'asm-2910-wave',
        mimeType: 'image/png',
        extension: 'png',
        sizeBytes: 3072,
        category: 'question_bank',
        accessLevel: 'restricted',
        resourceTypeRef: 'None',
        uploadedBy: w.tutorA1._id,
        status: 'active',
      }),
    ]);

    await Promise.all([
      CourseSubject.create({ instituteId: w.A._id, courseId: courseA._id, subjectId: subjectPhy._id, order: 1, assignedBy: w.ownerA._id }),
      TutorBranchAssignment.create({ instituteId: w.A._id, tutorId: tutorProfile._id, branchId: w.a1._id, assignedBy: w.ownerA._id }),
      User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: studentDoc._id } }),
      StudentGuardian.create({
        instituteId: w.A._id,
        studentId: studentDoc._id,
        parentId: parentDoc._id,
        relationshipType: 'FATHER',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
    ]);

    batchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'JEE Rankers',
      batchCode: 'RANK-1',
      tutors: [{ tutorId: tutorProfile._id, assignedBy: w.ownerA._id }],
      students: [{ studentId: studentDoc._id, enrolledBy: w.ownerA._id }],
      createdBy: w.ownerA._id,
    });
  });

  it('executes full Assessment Builder lifecycle across mixed question types, snapshots, scheduler, preview, notifications & revision v2', async () => {
    // 1. Seed Module 26-28 published questions across types
    const qMcq = (await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        courseId: String(courseA._id),
        subjectId: String(subjectPhy._id),
        questionType: 'single_choice',
        questionText: 'v1 Speed of light in vacuum?',
        options: [{ optionId: 'o1', text: '3x10^8 m/s' }, { optionId: 'o2', text: '3x10^6 m/s' }],
        answerKey: { correctOptionIds: ['o1'] },
        difficulty: 'easy',
        marks: 4,
        status: 'published',
      },
    })).body.data.question;

    const qNum = (await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        courseId: String(courseA._id),
        subjectId: String(subjectPhy._id),
        questionType: 'numerical',
        questionText: 'Gravitational acceleration near Earth surface (m/s^2)?',
        typeConfig: { numerical: { unit: 'm/s^2', decimalPrecision: 2 } },
        answerKey: { numericalKey: { comparisonMode: 'exact_tolerance', exactValue: 9.81, tolerance: 0.05 } },
        difficulty: 'medium',
        marks: 4,
        status: 'published',
      },
    })).body.data.question;

    const qImg = (await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        courseId: String(courseA._id),
        subjectId: String(subjectPhy._id),
        questionType: 'image_based',
        questionText: 'Identify wavelength marker on diagram.',
        attachmentFileIds: [String(diagramFile._id)],
        typeConfig: { imageQuestion: { interactionMode: 'fill_blank' } },
        answerKey: { acceptedAnswers: ['lambda'] },
        difficulty: 'hard',
        marks: 2,
        status: 'published',
      },
    })).body.data.question;

    // 2. Tutor builds scheduled_exam draft
    const draftRes = await http.post('/api/assessments', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        academicSessionId: String(sessionA._id),
        courseId: String(courseA._id),
        subjectId: String(subjectPhy._id),
        chapterNumbers: [1, 2],
        topics: ['Optics', 'Waves'],
        batchIds: [String(batchA1._id)],
        assessmentType: 'scheduled_exam',
        title: 'JEE Optics & Waves Midterm',
        instructions: 'No programmable calculators.',
        durationMinutes: 90,
        lateStartGraceMinutes: 10,
        passingMarks: 4,
        negativeMarkingPolicy: 'custom_ratio',
        customNegativeRatio: 0.25,
        shuffleQuestions: true,
        shuffleOptions: true,
        maxAttempts: 2,
      },
    });
    assert.equal(draftRes.status, 201);
    const asm = draftRes.body.data.assessment;

    // 3. Add manual MCQ + sample 2 remaining from pool in mixed mode
    await http.post(`/api/assessments/${asm._id}/questions`, {
      as: w.tutorA1,
      body: { items: [{ questionId: qMcq._id }] },
    });
    const mixedRes = await http.post(`/api/assessments/${asm._id}/sample-pool`, {
      as: w.tutorA1,
      body: {
        seed: 'jee-midterm-2026',
        replaceExisting: false,
        rules: [{ difficulty: 'all', requestedCount: 2 }],
      },
    });
    assert.equal(mixedRes.status, 200);
    assert.equal(mixedRes.body.data.assessment.questionCount, 3);
    assert.equal(mixedRes.body.data.assessment.totalMarks, 10);
    assert.equal(mixedRes.body.data.assessment.blueprint.selectionMode, 'mixed');

    // Confirm validation passes
    const valRes = await http.post(`/api/assessments/${asm._id}/validate-config`, { as: w.tutorA1 });
    assert.equal(valRes.status, 200);
    assert.equal(valRes.body.data.valid, true);

    // 4. Schedule publication -> run scheduler -> publish triggers student+parent notifications
    const tPub = new Date(Date.now() + 60 * 60 * 1000);
    const tStart = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const tEnd = new Date(Date.now() + 4 * 60 * 60 * 1000);

    const schedRes = await http.post(`/api/assessments/${asm._id}/publish`, {
      as: w.tutorA1,
      body: { scheduledPublishAt: tPub.toISOString(), startsAt: tStart.toISOString(), endsAt: tEnd.toISOString() },
    });
    assert.equal(schedRes.status, 200);
    assert.equal(schedRes.body.data.assessment.status, 'scheduled');

    await reconcileAssessments({ instituteId: w.A._id, now: new Date(tPub.getTime() + 1000) });

    // 5. Mutate original qMcq in Module 26 to v2 after snapshot lock -> verify Assessment snapshot stays v1!
    await http.patch(`/api/questions/${qMcq._id}`, {
      as: w.tutorA1,
      body: { questionText: 'v2 Changed Speed Question?', answerKey: { correctOptionIds: ['o2'] } },
    });

    // Student previews published exam safely (masked options & zero keys, original v1 prompt preserved!)
    const stuPrev = await http.get(`/api/assessments/${asm._id}/preview?includeAnswerKey=true`, { as: w.studentA1 });
    assert.equal(stuPrev.status, 200);
    assert.equal(stuPrev.body.data.includeAnswerKey, false);
    const snapMcqItem = stuPrev.body.data.questions.find((q) => String(q.questionId) === String(qMcq._id));
    assert.equal(snapMcqItem.questionText, 'v1 Speed of light in vacuum?');
    assert.equal(snapMcqItem.answerKey, undefined);

    // Confirm both student and parent received notification upon publish transition
    const notifCount = await Notification.countDocuments({
      category: 'assessment',
      recipientUserId: { $in: [w.studentA1._id, w.parentA1._id] },
    }).byTenant(w.A._id);
    assert.equal(notifCount, 2);

    // 6. Advance window to active -> closed -> create editable Revision v2 cleanly
    await reconcileAssessments({ instituteId: w.A._id, now: new Date(tEnd.getTime() + 1000) });
    const revRes = await http.post(`/api/assessments/${asm._id}/revision`, {
      as: w.tutorA1,
      body: { title: 'JEE Optics & Waves Makeup Exam' },
    });
    assert.equal(revRes.status, 201);
    assert.equal(revRes.body.data.assessment.assessmentVersion, 2);
    assert.equal(revRes.body.data.questions.length, 3);

    // Sanity check summary reflects closed v1 + draft v2
    const sumRes = await http.get('/api/assessments/summary', { as: w.tutorA1 });
    assert.equal(sumRes.status, 200);
    assert.equal(sumRes.body.data.byStatus.closed, 1);
    assert.equal(sumRes.body.data.byStatus.draft, 1);

    // Explicitly verify qNum and qImg were included in snapshot
    const qIds = new Set(revRes.body.data.questions.map((x) => String(x.questionId)));
    assert.ok(qIds.has(String(qNum._id)) && qIds.has(String(qImg._id)));
  });
});
