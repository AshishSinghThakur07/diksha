// tests/unit/questionBank.model.test.js
// Module 26 Sprint 02 — Question, QuestionVersion, QuestionBank & QuestionBankItem Mongoose models & tenantScope tests.

const { describe, it, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { connect, clear, disconnect, syncIndexes } = require('../helpers/db');
const { src } = require('../helpers/server');

const { createInstitute, createUser } = require('../helpers/factories');
const Subject = src('models/Subject');
const Question = src('models/Question');
const QuestionVersion = src('models/QuestionVersion');
const QuestionBank = src('models/QuestionBank');
const QuestionBankItem = src('models/QuestionBankItem');

describe('Module 26 Sprint 02 — Question Bank Models, Indexes, Validation & Tenant Isolation', () => {
  before(async () => {
    await connect();
    await syncIndexes(Question, QuestionVersion, QuestionBank, QuestionBankItem);
  });

  afterEach(async () => {
    await clear();
  });

  after(async () => {
    await disconnect();
  });

  it('creates Question with protected select:false answerKey/explanation, computes duplicateSignature, and strips secrets in toSafeJSON()', async () => {
    const { _id: instId } = await createInstitute();
    const { _id: userId } = await createUser(instId, 'teacher');
    const { _id: subjectId } = await Subject.create({ instituteId: instId, name: 'Physics', subjectCode: 'PHY', createdBy: userId });

    const q = await Question.create({
      instituteId: instId,
      subjectId,
      questionType: 'single_choice',
      questionText: 'What is Newton’s second law formula?',
      options: [
        { optionId: 'opt_1', text: 'F = m * a', order: 1 },
        { optionId: 'opt_2', text: 'E = m * c^2', order: 2 },
      ],
      answerKey: { correctOptionIds: ['opt_1'] },
      explanation: 'Force equals mass times acceleration.',
      difficulty: 'easy',
      marks: 4,
      negativeMarks: 1,
      tags: ['Physics', 'Laws of Motion', 'physics'],
      status: 'published',
      createdBy: userId,
    });

    assert.equal(q.version, 1);
    assert.equal(q.evaluationMethod, 'auto');
    assert.deepEqual(q.tags, ['physics', 'laws of motion']);
    assert.match(q.duplicateSignature, /^[a-f0-9]{64}$/);

    // Default query hides answerKey & explanation via select:false
    const defaultFetched = await Question.findById(q._id).byTenant(instId).lean();
    assert.equal(defaultFetched.answerKey, undefined);
    assert.equal(defaultFetched.explanation, undefined);

    // Explicitly selected answerKey is stripped unless includeAnswerKey:true
    const withSecret = await Question.findById(q._id).select('+answerKey +explanation').byTenant(instId);
    const publicSafe = withSecret.toSafeJSON({ includeAnswerKey: false });
    assert.equal(publicSafe.answerKey, undefined);
    assert.equal(publicSafe.explanation, undefined);
    assert.equal(publicSafe.duplicateSignature, undefined);

    const mgmtSafe = withSecret.toSafeJSON({ includeAnswerKey: true });
    assert.deepEqual(mgmtSafe.answerKey.correctOptionIds, ['opt_1']);
    assert.equal(mgmtSafe.explanation, 'Force equals mass times acceleration.');

    // Verify Question indexes
    const idxNames = (await Question.collection.indexes()).map((i) => i.name);
    for (const expected of [
      'idx_q_inst_status_created',
      'idx_q_inst_subj_diff_type',
      'idx_q_inst_course_ch',
      'idx_q_creator',
      'idx_q_duplicate_sig',
      'idx_q_tags',
      'idx_q_text_search',
      'idx_q_idempotency',
    ]) {
      assert.ok(idxNames.includes(expected), `Missing index: ${expected}`);
    }
  });

  it('enforces type-specific validation (true_false option count, negativeMarks <= marks, valid optionIds, fill_blank answers)', async () => {
    const { _id: instId } = await createInstitute();
    const { _id: userId } = await createUser(instId, 'teacher');

    await assert.rejects(
      () =>
        Question.create({
          instituteId: instId,
          questionType: 'true_false',
          questionText: 'Water boils at 100C at sea level.',
          options: [
            { optionId: 'opt_1', text: 'True', order: 1 },
            { optionId: 'opt_2', text: 'False', order: 2 },
            { optionId: 'opt_3', text: 'Maybe', order: 3 },
          ],
          answerKey: { correctOptionIds: ['opt_1'] },
          marks: 1,
          createdBy: userId,
        }),
      /ValidationError/
    );

    await assert.rejects(
      () =>
        Question.create({
          instituteId: instId,
          questionType: 'single_choice',
          questionText: 'Invalid negative marks test',
          options: [
            { optionId: 'a', text: 'A', order: 1 },
            { optionId: 'b', text: 'B', order: 2 },
          ],
          answerKey: { correctOptionIds: ['a'] },
          marks: 2,
          negativeMarks: 3,
          createdBy: userId,
        }),
      /ValidationError/
    );

    await assert.rejects(
      () =>
        Question.create({
          instituteId: instId,
          questionType: 'fill_blank',
          questionText: 'The SI unit of force is ____.',
          answerKey: { acceptedAnswers: [] },
          marks: 2,
          createdBy: userId,
        }),
      /ValidationError/
    );

    const subj = await Question.create({
      instituteId: instId,
      questionType: 'subjective',
      questionText: 'Explain conservation of angular momentum with an example.',
      answerKey: { sampleAnswer: 'Torque = dL/dt = 0 implies L is constant.', rubric: '2 marks definition, 3 marks example' },
      marks: 5,
      createdBy: userId,
    });
    assert.equal(subj.evaluationMethod, 'manual');
  });

  it('enforces tenantScope, unique QuestionVersion, and unique QuestionBankItem M:N associations', async () => {
    const { _id: instA } = await createInstitute();
    const { _id: instB } = await createInstitute();
    const { _id: userId } = await createUser(instA, 'teacher');

    await assert.rejects(() => Question.find({}), /TenantScopeError/);
    await assert.rejects(() => QuestionBank.find({}), /TenantScopeError/);
    await assert.rejects(() => QuestionVersion.find({}), /TenantScopeError/);
    await assert.rejects(() => QuestionBankItem.find({}), /TenantScopeError/);

    const q = await Question.create({
      instituteId: instA,
      questionType: 'fill_blank',
      questionText: 'Chemical symbol for gold is ____.',
      answerKey: { acceptedAnswers: ['Au'] },
      marks: 2,
      createdBy: userId,
    });

    await QuestionVersion.create({
      instituteId: instA,
      questionId: q._id,
      version: 1,
      changeType: 'created',
      changedBy: userId,
      snapshot: {
        questionType: q.questionType,
        evaluationMethod: q.evaluationMethod,
        questionText: q.questionText,
        answerKey: { acceptedAnswers: ['Au'] },
        difficulty: q.difficulty,
        marks: q.marks,
        status: q.status,
      },
    });

    await assert.rejects(
      () =>
        QuestionVersion.create({
          instituteId: instA,
          questionId: q._id,
          version: 1,
          changeType: 'updated',
          changedBy: userId,
          snapshot: {
            questionType: q.questionType,
            evaluationMethod: q.evaluationMethod,
            questionText: q.questionText,
            difficulty: q.difficulty,
            marks: q.marks,
            status: q.status,
          },
        }),
      { code: 11000 }
    );

    const bank1 = await QuestionBank.create({ instituteId: instA, name: 'Chemistry Core', ownerId: userId, createdBy: userId });
    const bank2 = await QuestionBank.create({ instituteId: instA, name: 'Mock Test Pool', ownerId: userId, createdBy: userId });

    await QuestionBankItem.create({ instituteId: instA, questionBankId: bank1._id, questionId: q._id, order: 1, addedBy: userId });
    await QuestionBankItem.create({ instituteId: instA, questionBankId: bank2._id, questionId: q._id, order: 1, addedBy: userId });

    // Duplicate same question in same bank rejected
    await assert.rejects(
      () => QuestionBankItem.create({ instituteId: instA, questionBankId: bank1._id, questionId: q._id, order: 2, addedBy: userId }),
      { code: 11000 }
    );

    const instBCount = await Question.countDocuments({}).byTenant(instB);
    assert.equal(instBCount, 0);
  });
});
