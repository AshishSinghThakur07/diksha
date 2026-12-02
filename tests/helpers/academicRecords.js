const f = require('./factories');
const { src } = require('./server');

async function tenantRecords() {
  const { _id: instituteId } = await f.createInstitute();
  const { _id: userId } = await f.createUser(instituteId, 'teacher');
  const { _id: branchId } = await f.createBranch(instituteId);
  return { instituteId, userId, branchId };
}

const student = (instituteId, branchId) => f.createStudent(instituteId, branchId);
const assessment = (instituteId, userId) =>
  src('models/Assessment').create({
    instituteId,
    createdBy: userId,
    title: 'Test assessment',
  });
const question = (instituteId, userId) =>
  src('models/Question').create({
    instituteId,
    createdBy: userId,
    questionText: 'Which unit measures force?',
    questionType: 'single_choice',
    options: [
      { optionId: 'o1', text: 'Newton' },
      { optionId: 'o2', text: 'Joule' },
    ],
    answerKey: { correctOptionIds: ['o1'] },
    marks: 4,
  });
async function assessmentItems(instituteId, userId) {
  const { _id: asmId } = await assessment(instituteId, userId);
  const { _id: qId } = await question(instituteId, userId);
  const { _id: aqId } = await src('models/AssessmentQuestion').create({
    instituteId,
    assessmentId: asmId,
    assessmentVersion: 1,
    questionId: qId,
    questionVersion: 1,
    order: 1,
    marks: 4,
    questionType: 'single_choice',
    questionSnapshot: { questionText: 'Which unit measures force?' },
    snapshotAnswerKey: { correctOptionIds: ['o1'] },
    createdBy: userId,
  });
  return { asmId, qId, aqId };
}
module.exports = { tenantRecords, student, assessment, question, assessmentItems };
