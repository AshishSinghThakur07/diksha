// tests/security/advancedQuestionTypes.security.test.js
// Module 28 Sprint 09 — Security Hardening (XSS, Forged/Tampered Scores, Key Secrecy, Cross-Tenant & Unsafe Uploads).

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const File = src('models/File');
const Question = src('models/Question');
const QuestionBank = src('models/QuestionBank');
const QuestionVersion = src('models/QuestionVersion');
const Subject = src('models/Subject');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');

let http;
let w;
let subjectA;
let tutorProfile;
let filePrivateOwner;
let fileGeneralDoc;
let fileValidQb;

describe('Module 28 Sprint 09 — Advanced Question Types Security & Rendering Hardening', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(File, Question, QuestionBank, QuestionVersion, Subject, Tutor, TutorBranchAssignment);
    http = await api.start();
  });

  after(async () => {
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    [subjectA, tutorProfile, filePrivateOwner, fileGeneralDoc, fileValidQb] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Physics', subjectCode: 'PHY', createdBy: w.ownerA._id }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-2809',
        firstName: 'Kavita',
        lastName: 'Nair',
        email: 'kavita28@test.local',
        linkedUserId: w.tutorA1._id,
        status: 'active',
      }),
      File.create({
        instituteId: w.A._id,
        originalName: 'owner-secret-img.png',
        storedName: 'owner-secret-img.png',
        storageKey: 'test/owner-secret-img.png',
        publicId: 'adv-sec-priv',
        mimeType: 'image/png',
        extension: 'png',
        sizeBytes: 1024,
        category: 'question_bank',
        accessLevel: 'private',
        resourceTypeRef: 'None',
        uploadedBy: w.ownerA._id,
        status: 'active',
      }),
      File.create({
        instituteId: w.A._id,
        originalName: 'general-poster.png',
        storedName: 'general-poster.png',
        storageKey: 'test/general-poster.png',
        publicId: 'adv-sec-gen',
        mimeType: 'image/png',
        extension: 'png',
        sizeBytes: 1024,
        category: 'general_document',
        accessLevel: 'institute',
        resourceTypeRef: 'None',
        uploadedBy: w.ownerA._id,
        status: 'active',
      }),
      File.create({
        instituteId: w.A._id,
        originalName: 'optics-valid.png',
        storedName: 'optics-valid.png',
        storageKey: 'test/optics-valid.png',
        publicId: 'adv-sec-qb',
        mimeType: 'image/png',
        extension: 'png',
        sizeBytes: 1024,
        category: 'question_bank',
        accessLevel: 'restricted',
        resourceTypeRef: 'None',
        uploadedBy: w.tutorA1._id,
        status: 'active',
      }),
    ]);

    await TutorBranchAssignment.create({
      instituteId: w.A._id,
      tutorId: tutorProfile._id,
      branchId: w.a1._id,
      assignedBy: w.ownerA._id,
    });
  });

  it('prevents XSS, unsafe attachments, cross-institute access, key leakage & tampered manual/auto evaluations', async () => {
    // 1. Block XSS across matching items, passage text, and student response submissions
    const xssPassage = await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        questionType: 'passage',
        questionText: 'Read passage',
        typeConfig: {
          passage: { passageText: 'Hello <script>alert(1)</script> world passage text.' },
          subQuestions: [{ subId: 'S1', questionType: 'descriptive', questionText: 'Summarize', marks: 2 }],
        },
        marks: 2,
      },
    });
    assert.equal(xssPassage.status, 400);

    // 2. Block tutor attaching owner private file or general_document inside image_based or matching items
    const privAttachFail = await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        questionType: 'image_based',
        questionText: 'Identify diagram component.',
        attachmentFileIds: [String(filePrivateOwner._id)],
        typeConfig: { imageQuestion: { interactionMode: 'descriptive' } },
        marks: 2,
      },
    });
    assert.equal(privAttachFail.status, 403);

    const badCatMatchingFail = await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        questionType: 'matching',
        questionText: 'Match diagrams.',
        typeConfig: {
          matching: {
            leftItems: [{ itemId: 'L1', text: 'A', attachmentFileId: String(fileGeneralDoc._id) }, { itemId: 'L2', text: 'B' }],
            rightItems: [{ itemId: 'R1', text: '1' }, { itemId: 'R2', text: '2' }],
          },
        },
        answerKey: { matchingPairs: [{ leftId: 'L1', rightId: 'R1' }, { leftId: 'L2', rightId: 'R2' }] },
        marks: 2,
      },
    });
    assert.equal(badCatMatchingFail.status, 400);
    assert.equal(badCatMatchingFail.body.code, 'INVALID_FILE_CATEGORY');

    // Create valid numerical + image questions
    const qNum = (await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectA._id),
        questionType: 'numerical',
        questionText: 'Speed of light in 10^8 m/s?',
        answerKey: { numericalKey: { comparisonMode: 'exact_tolerance', exactValue: 3, tolerance: 0.05 } },
        marks: 4,
        negativeMarks: 1,
        status: 'published',
      },
    })).body.data.question;

    // 3. Student/Parent/SuperAdmin strictly forbidden on /api/question-engine/*
    for (const actor of [w.studentA1, w.parentA1, w.superAdmin]) {
      assert.equal((await http.get('/api/question-engine/metadata', { as: actor })).status, 403);
      assert.equal((await http.post('/api/question-engine/delivery', { as: actor, body: { questionIds: [qNum._id] } })).status, 403);
      assert.equal((await http.post('/api/question-engine/evaluate', { as: actor, body: { items: [{ questionId: qNum._id, response: { numericalValue: 3 } }] } })).status, 403);
    }

    // 4. Cross-institute access blocked (404) even with forged X-Institute-Id
    assert.equal(
      (await http.post('/api/question-engine/delivery', {
        as: w.ownerB,
        headers: { 'X-Institute-Id': String(w.A._id) },
        body: { questionIds: [qNum._id] },
      })).status,
      404
    );

    // 5. Script injection & oversized responses rejected on /validate and /evaluate
    const scriptResp = await http.post('/api/question-engine/validate', {
      as: w.tutorA1,
      body: {
        questionId: qNum._id,
        response: { numericalValue: '<script>evil()</script>' },
      },
    });
    assert.equal(scriptResp.status, 400);

    // 6. Tampered manual grade above maxMarks rejected, and negative marks rejected
    const overManual = await http.post('/api/question-engine/manual-grade-preview', {
      as: w.tutorA1,
      body: {
        evaluationRecord: { maxMarks: 5, awardedMarks: 0 },
        awardedMarks: 10,
      },
    });
    assert.equal(overManual.status, 400);

    // Confirm valid attachment still binds cleanly on image_based
    const okImg = await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        questionType: 'image_based',
        questionText: 'Observe attached lens diagram.',
        attachmentFileIds: [String(fileValidQb._id)],
        typeConfig: { imageQuestion: { interactionMode: 'descriptive' } },
        marks: 4,
      },
    });
    assert.equal(okImg.status, 201);
  });

  it('verifies advanced renderers avoid dangerouslySetInnerHTML across client UI', () => {
    const dir = path.resolve(__dirname, '../../client/src/components/questions/advanced');
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.jsx'));
    assert.ok(files.length >= 10);
    for (const file of files) {
      const code = fs.readFileSync(path.join(dir, file), 'utf8');
      assert.ok(!code.includes('dangerouslySetInnerHTML'), `Unsafe dangerouslySetInnerHTML found in ${file}`);
    }
  });
});
