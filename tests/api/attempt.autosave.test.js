// tests/api/attempt.autosave.test.js
// Module 30 Sprint 05 — Polymorphic Response Saving, Masked Option Unmasking, Revision Concurrency, Batch Recovery & Policy Enforcement.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Assessment = src('models/Assessment');
const AssessmentAttempt = src('models/AssessmentAttempt');
const AssessmentQuestion = src('models/AssessmentQuestion');
const AssessmentResponse = src('models/AssessmentResponse');
const Batch = src('models/Batch');
const File = src('models/File');
const Question = src('models/Question');
const Student = src('models/Student');
const Subject = src('models/Subject');
const User = src('models/User');

let http;
let w;
let subjectMath;
let batchA1;
let studentDoc;
let qMcq;
let qMulti;
let qFill;
let qMatch;
let qOrder;
let qNum;
let qSubj;
let ownFile;
let otherTenantFile;

describe('Module 30 Sprint 05 — Response Saving, Autosave Batch Recovery, Policies & Concurrency', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Assessment,
      AssessmentAttempt,
      AssessmentQuestion,
      AssessmentResponse,
      Batch,
      File,
      Question,
      Student,
      Subject,
      User
    );
    http = await api.start();
  });

  after(async () => {
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    [subjectMath, studentDoc] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Physics', subjectCode: 'PHY305', createdBy: w.ownerA._id }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-3005A',
        firstName: 'Kavya',
        lastName: 'Rao',
        email: 'kavya3005@test.local',
        phone: '9876501011',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
    ]);

    await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: studentDoc._id } });

    [batchA1, ownFile, otherTenantFile] = await Promise.all([
      Batch.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        name: 'Attempt Autosave Batch',
        batchCode: 'AAB-3005',
        students: [{ studentId: studentDoc._id, enrolledBy: w.ownerA._id }],
        createdBy: w.ownerA._id,
      }),
      File.create({
        instituteId: w.A._id,
        originalName: 'diagram-solution.png',
        storedName: 'diagram-solution-3005.png',
        publicId: 'att-3005-own-file',
        mimeType: 'image/png',
        extension: 'png',
        sizeBytes: 2048,
        category: 'assignment',
        accessLevel: 'restricted',
        resourceTypeRef: 'None',
        uploadedBy: w.studentA1._id,
        status: 'active',
      }),
      File.create({
        instituteId: w.B._id,
        originalName: 'secret-b.png',
        storedName: 'secret-b-3005.png',
        publicId: 'att-3005-other-file',
        mimeType: 'image/png',
        extension: 'png',
        sizeBytes: 1024,
        category: 'assignment',
        accessLevel: 'restricted',
        resourceTypeRef: 'None',
        uploadedBy: w.ownerB._id,
        status: 'active',
      }),
    ]);

    const qSpecs = [
      {
        questionType: 'single_choice',
        questionText: 'SI unit of force?',
        options: [{ optionId: 'opt_a', text: 'Newton' }, { optionId: 'opt_b', text: 'Joule' }],
        answerKey: { correctOptionIds: ['opt_a'] },
        marks: 4,
        negativeMarks: 1,
      },
      {
        questionType: 'multiple_choice',
        questionText: 'Select scalar quantities.',
        options: [{ optionId: 'm1', text: 'Mass' }, { optionId: 'm2', text: 'Velocity' }, { optionId: 'm3', text: 'Speed' }],
        answerKey: { correctOptionIds: ['m1', 'm3'] },
        marks: 4,
        negativeMarks: 0,
      },
      {
        questionType: 'fill_blank',
        questionText: 'Water freezes at [[b1]] C.',
        typeConfig: { blanks: [{ blankId: 'b1', label: 'Temp' }] },
        answerKey: { blankAnswers: [{ blankId: 'b1', acceptedAnswers: ['0'], caseSensitive: false }] },
        marks: 2,
      },
      {
        questionType: 'matching',
        questionText: 'Match quantities with units.',
        typeConfig: {
          matching: {
            leftItems: [{ itemId: 'L1', text: 'Force' }, { itemId: 'L2', text: 'Energy' }],
            rightItems: [{ itemId: 'R1', text: 'Newton' }, { itemId: 'R2', text: 'Joule' }],
          },
        },
        answerKey: { matchingPairs: [{ leftId: 'L1', rightId: 'R1' }, { leftId: 'L2', rightId: 'R2' }] },
        marks: 2,
      },
      {
        questionType: 'ordering',
        questionText: 'Order prefixes ascending.',
        typeConfig: {
          ordering: {
            items: [{ itemId: 'O1', text: 'Milli' }, { itemId: 'O2', text: 'Kilo' }],
          },
        },
        answerKey: { correctOrderIds: ['O1', 'O2'] },
        marks: 2,
      },
      {
        questionType: 'numerical',
        questionText: 'Compute 12 * 3.',
        typeConfig: { numerical: { unit: '', decimalPrecision: 2 } },
        answerKey: { numericalKey: { comparisonMode: 'exact_tolerance', exactValue: 36, tolerance: 0 } },
        marks: 3,
      },
      {
        questionType: 'short_answer',
        questionText: 'State Newton second law.',
        answerKey: { sampleAnswer: 'F = ma' },
        marks: 5,
      },
    ];

    const createdQs = [];
    for (const spec of qSpecs) {
      const r = await http.post('/api/questions', {
        as: w.ownerA,
        body: { subjectId: String(subjectMath._id), status: 'published', ...spec },
      });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      createdQs.push(r.body.data.question);
    }
    [qMcq, qMulti, qFill, qMatch, qOrder, qNum, qSubj] = createdQs;
  });

  const createPublishedExam = async ({
    questions = [qMcq, qMulti, qFill, qMatch, qOrder, qNum, qSubj],
    navigationPolicy = 'free',
    reviewPolicy = 'allow_review_before_submit',
    shuffleOptions = true,
    durationMinutes = 30,
  } = {}) => {
    const asmRes = await http.post('/api/assessments', {
      as: w.ownerA,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectMath._id),
        batchIds: [String(batchA1._id)],
        title: 'Autosave Assessment',
        assessmentType: 'online_assessment',
        visibility: 'batch_restricted',
        durationMinutes,
        maxAttempts: 2,
        passingMarks: 1,
        navigationPolicy,
        reviewPolicy,
        shuffleOptions,
        startsAt: new Date(Date.now() - 5 * 60000).toISOString(),
        endsAt: new Date(Date.now() + 120 * 60000).toISOString(),
      },
    });
    assert.equal(asmRes.status, 201, JSON.stringify(asmRes.body));
    const assessment = asmRes.body.data.assessment;

    const addRes = await http.post(`/api/assessments/${assessment._id}/questions`, {
      as: w.ownerA,
      body: { items: questions.map((q) => ({ questionId: q._id })) },
    });
    assert.equal(addRes.status, 200, JSON.stringify(addRes.body));

    const pubRes = await http.post(`/api/assessments/${assessment._id}/publish`, { as: w.ownerA, body: {} });
    assert.equal(pubRes.status, 200, JSON.stringify(pubRes.body));

    const startRes = await http.post(`/api/assessment-attempts/assessments/${assessment._id}/start`, {
      as: w.studentA1,
      body: {},
    });
    assert.equal(startRes.status, 201, JSON.stringify(startRes.body));
    return { assessment, bundle: startRes.body.data };
  };

  it('saves polymorphic responses, unmasks delivered option IDs cleanly into canonical storage, and masks back on reload', async () => {
    const { bundle } = await createPublishedExam();
    const attemptId = bundle.attempt._id;

    const mcqDelivered = bundle.questions.find((q) => q.questionId === String(qMcq._id));
    const newtonOpt = mcqDelivered.options.find((o) => o.text === 'Newton');
    assert.ok(newtonOpt.optionId.startsWith('opt_d_'));

    // Reject forged/raw canonical optionId bypass
    const forgedRes = await http.put(`/api/assessment-attempts/${attemptId}/responses/${qMcq._id}`, {
      as: w.studentA1,
      body: { response: { selectedOptionIds: ['opt_a'] } },
    });
    assert.equal(forgedRes.status, 400);
    assert.equal(forgedRes.body.code, 'INVALID_OPTION_ID');

    // Save genuine masked optionId with clientSaveId
    const saveMcq = await http.put(`/api/assessment-attempts/${attemptId}/responses/${qMcq._id}`, {
      as: w.studentA1,
      body: {
        response: { selectedOptionIds: [newtonOpt.optionId] },
        clientSaveId: 'save-mcq-1',
        currentQuestionIndex: 1,
      },
    });
    assert.equal(saveMcq.status, 200, JSON.stringify(saveMcq.body));
    assert.equal(saveMcq.body.data.response.isAnswered, true);
    assert.equal(saveMcq.body.data.response.responseStatus, 'answered');
    assert.deepEqual(saveMcq.body.data.response.responsePayload.selectedOptionIds, [newtonOpt.optionId]);
    assert.equal(saveMcq.body.data.summary.answeredCount, 1);
    assert.equal(saveMcq.body.data.summary.visitedCount, 1);

    // Verify DB stores canonical optionId ('opt_a') cleanly for Module 31 grading
    const dbResp = await AssessmentResponse.findOne({ attemptId, questionId: qMcq._id }).byTenant(w.A._id).lean();
    assert.deepEqual(dbResp.responsePayload.selectedOptionIds, ['opt_a']);

    // Idempotent duplicate clientSaveId does not bump revision
    const dupSave = await http.put(`/api/assessment-attempts/${attemptId}/responses/${qMcq._id}`, {
      as: w.studentA1,
      body: { response: { selectedOptionIds: [newtonOpt.optionId] }, clientSaveId: 'save-mcq-1' },
    });
    assert.equal(dupSave.status, 200);
    assert.equal(dupSave.body.data.deduplicated, true);
    assert.equal(dupSave.body.data.response.revision, 1);

    // Revisit (markVisitedOnly) must NOT erase saved answer
    const visitOnly = await http.put(`/api/assessment-attempts/${attemptId}/responses/${qMcq._id}`, {
      as: w.studentA1,
      body: { markVisitedOnly: true },
    });
    assert.equal(visitOnly.status, 200);
    assert.equal(visitOnly.body.data.response.isAnswered, true);
    assert.deepEqual(visitOnly.body.data.response.responsePayload.selectedOptionIds, [newtonOpt.optionId]);

    // Batch recovery across fill_blank, matching, ordering, numerical, short_answer + own attachment
    const batchRes = await http.post(`/api/assessment-attempts/${attemptId}/responses/batch`, {
      as: w.studentA1,
      body: {
        currentQuestionIndex: 5,
        items: [
          { questionId: String(qFill._id), response: { blankResponses: { b1: '0' } }, clientSaveId: 'b-fill' },
          { questionId: String(qMatch._id), response: { matchingPairs: [{ leftId: 'L1', rightId: 'R1' }, { leftId: 'L2', rightId: 'R2' }] }, clientSaveId: 'b-match' },
          { questionId: String(qOrder._id), response: { orderedIds: ['O1', 'O2'] }, clientSaveId: 'b-ord' },
          { questionId: String(qNum._id), response: { numericalValue: 36 }, clientSaveId: 'b-num' },
          {
            questionId: String(qSubj._id),
            response: { textResponse: 'Rate of change of momentum is proportional to force.', attachmentFileIds: [String(ownFile._id)] },
            clientSaveId: 'b-subj',
          },
        ],
      },
    });
    assert.equal(batchRes.status, 200, JSON.stringify(batchRes.body));
    assert.equal(batchRes.body.data.summary.answeredCount, 6);
    assert.equal(batchRes.body.data.summary.visitedCount, 6);

    // Reload masked response state cleanly
    const reloadState = await http.get(`/api/assessment-attempts/${attemptId}/responses`, { as: w.studentA1 });
    assert.equal(reloadState.status, 200);
    const reloadedMcq = reloadState.body.data.responses.find((r) => r.questionId === String(qMcq._id));
    assert.deepEqual(reloadedMcq.responsePayload.selectedOptionIds, [newtonOpt.optionId]);

    // Cross-tenant file attachment rejected cleanly
    const crossFile = await http.put(`/api/assessment-attempts/${attemptId}/responses/${qSubj._id}`, {
      as: w.studentA1,
      body: { response: { textResponse: 'Answer', attachmentFileIds: [String(otherTenantFile._id)] } },
    });
    assert.equal(crossFile.status, 400);
    assert.equal(crossFile.body.code, 'INVALID_ATTACHMENT');
  });

  it('ignores stale expectedRevision saves cleanly without losing newer answers', async () => {
    const { bundle } = await createPublishedExam({ questions: [qFill] });
    const attemptId = bundle.attempt._id;

    const r1 = await http.put(`/api/assessment-attempts/${attemptId}/responses/${qFill._id}`, {
      as: w.studentA1,
      body: { response: { blankResponses: { b1: '10' } }, clientSaveId: 'rev-1' },
    });
    assert.equal(r1.body.data.response.revision, 1);

    const r2 = await http.put(`/api/assessment-attempts/${attemptId}/responses/${qFill._id}`, {
      as: w.studentA1,
      body: { response: { blankResponses: { b1: '0' } }, expectedRevision: 1, clientSaveId: 'rev-2' },
    });
    assert.equal(r2.body.data.response.revision, 2);

    // Delayed network request carrying stale expectedRevision: 1 must NOT overwrite '0' back to '999'
    const stale = await http.put(`/api/assessment-attempts/${attemptId}/responses/${qFill._id}`, {
      as: w.studentA1,
      body: { response: { blankResponses: { b1: '999' } }, expectedRevision: 1, clientSaveId: 'rev-stale' },
    });
    assert.equal(stale.status, 200);
    assert.equal(stale.body.data.staleIgnored, true);
    assert.equal(stale.body.data.response.revision, 2);
    assert.equal(stale.body.data.response.responsePayload.blankResponses.b1, '0');
  });

  it('enforces sequential navigationPolicy, lock_reviewed reviewPolicy, and expired save blocks', async () => {
    const seq = await createPublishedExam({
      questions: [qMcq, qFill, qNum],
      navigationPolicy: 'sequential',
    });
    const seqId = seq.bundle.attempt._id;

    const skipRes = await http.put(`/api/assessment-attempts/${seqId}/responses/${qNum._id}`, {
      as: w.studentA1,
      body: { response: { numericalValue: 36 } },
    });
    assert.equal(skipRes.status, 403);
    assert.equal(skipRes.body.code, 'SEQUENTIAL_NAVIGATION_LOCKED');

    const q1Opt = seq.bundle.questions[0].options[0].optionId;
    const step1 = await http.put(`/api/assessment-attempts/${seqId}/responses/${qMcq._id}`, {
      as: w.studentA1,
      body: { response: { selectedOptionIds: [q1Opt] } },
    });
    assert.equal(step1.status, 200);

    const step2 = await http.put(`/api/assessment-attempts/${seqId}/responses/${qFill._id}`, {
      as: w.studentA1,
      body: { response: { blankResponses: { b1: '0' } } },
    });
    assert.equal(step2.status, 200);

    const backRes = await http.put(`/api/assessment-attempts/${seqId}/responses/${qMcq._id}`, {
      as: w.studentA1,
      body: { response: { selectedOptionIds: [] } },
    });
    assert.equal(backRes.status, 403);
    assert.equal(backRes.body.code, 'SEQUENTIAL_NAVIGATION_LOCKED');

    const lockExam = await createPublishedExam({
      questions: [qFill, qNum],
      reviewPolicy: 'lock_reviewed',
    });
    const lockId = lockExam.bundle.attempt._id;

    await http.put(`/api/assessment-attempts/${lockId}/responses/${qFill._id}`, {
      as: w.studentA1,
      body: { response: { blankResponses: { b1: '0' } } },
    });
    const markRes = await http.post(`/api/assessment-attempts/${lockId}/questions/${qFill._id}/review`, {
      as: w.studentA1,
      body: { markedForReview: true },
    });
    assert.equal(markRes.status, 200);
    assert.equal(markRes.body.data.response.lockedByReview, true);
    assert.equal(markRes.body.data.response.responseStatus, 'answered_and_marked');

    const editLocked = await http.put(`/api/assessment-attempts/${lockId}/responses/${qFill._id}`, {
      as: w.studentA1,
      body: { response: { blankResponses: { b1: '5' } } },
    });
    assert.equal(editLocked.status, 403);
    assert.equal(editLocked.body.code, 'REVIEW_LOCKED');

    const unmarkLocked = await http.post(`/api/assessment-attempts/${lockId}/questions/${qFill._id}/review`, {
      as: w.studentA1,
      body: { markedForReview: false },
    });
    assert.equal(unmarkLocked.status, 403);

    await AssessmentAttempt.collection.updateOne(
      { _id: new AssessmentAttempt.base.Types.ObjectId(lockId) },
      { $set: { expiresAt: new Date(Date.now() - 5000) } }
    );
    const expiredSave = await http.put(`/api/assessment-attempts/${lockId}/responses/${qNum._id}`, {
      as: w.studentA1,
      body: { response: { numericalValue: 36 } },
    });
    assert.equal(expiredSave.status, 409);
    assert.equal(expiredSave.body.code, 'ATTEMPT_EXPIRED');

    const dbExpired = await AssessmentAttempt.findById(lockId).byTenant(w.A._id).lean();
    assert.equal(dbExpired.status, 'auto_submitted');

    const tutorWrite = await http.put(`/api/assessment-attempts/${seqId}/responses/${qNum._id}`, {
      as: w.tutorA1,
      body: { response: { numericalValue: 36 } },
    });
    assert.equal(tutorWrite.status, 403);
  });
});
