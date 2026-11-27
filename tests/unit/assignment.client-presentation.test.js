// tests/unit/assignment.client-presentation.test.js
// Module 24 Sprint 07 — Client Zod Schemas & Assignment Presentation Helpers Tests.

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');

let pres;

describe('Module 24 Sprint 07 — Client Assignment Zod & Presentation Helpers', () => {
  before(async () => {
    pres = await import(pathToFileURL(path.resolve(__dirname, '../../client/src/utils/assignmentPresentation.js')).href);
  });

  it('validates assignment creation, student submission, and teacher evaluation Zod schemas', () => {
    assert.equal(pres.assignmentStatusMeta('published').label, 'Published');
    assert.equal(pres.studentStatusMeta('resubmission_requested').label, 'Revision Requested');
    assert.equal(pres.assignmentTypeLabel('written_assignment'), 'Written Assignment');
    assert.equal(pres.formatMarksDisplay({ marksAwarded: 19 }, 25), '19 / 25');
    assert.equal(pres.formatMarksDisplay(null, 25), '— / 25');

    // Assignment schema checks passing <= maximum and batch requirement
    const badAsg = pres.assignmentFormSchema.safeParse({
      title: 'Hi',
      maximumMarks: 20,
      passingMarks: 25,
      dueAt: '2027-01-01T12:00',
      batchIds: [],
      allowedSubmissionTypes: ['file'],
    });
    assert.equal(badAsg.success, false);

    const goodAsg = pres.assignmentFormSchema.safeParse({
      title: 'Electrostatics Practice 01',
      maximumMarks: 40,
      passingMarks: 15,
      dueAt: '2027-01-01T12:00',
      batchIds: ['507f1f77bcf86cd799439011'],
      allowedSubmissionTypes: ['file', 'file_and_text'],
      status: 'published',
    });
    assert.equal(goodAsg.success, true, JSON.stringify(goodAsg.error));

    // Submission schema checks required text/file depending on mode
    const subSchema = pres.createSubmissionFormSchema({
      allowedSubmissionTypes: ['file', 'file_and_text'],
      maximumFileCount: 2,
      maximumTextLength: 500,
    });
    assert.equal(
      subSchema.safeParse({ submissionType: 'text', textResponse: 'Hello', fileIds: [] }).success,
      false
    );
    assert.equal(
      subSchema.safeParse({ submissionType: 'file', textResponse: '', fileIds: [] }).success,
      false
    );
    assert.equal(
      subSchema.safeParse({ submissionType: 'file_and_text', textResponse: 'Attached sheet', fileIds: ['file-1'] }).success,
      true
    );

    // Evaluation schema blocks marks above maximumMarks
    const evalSchema = pres.createEvaluationFormSchema(25);
    assert.equal(evalSchema.safeParse({ marksAwarded: 26, teacherFeedback: 'Great' }).success, false);
    assert.equal(evalSchema.safeParse({ marksAwarded: 24, teacherFeedback: 'Great' }).success, true);

    assert.equal(pres.requestResubmissionFormSchema.safeParse({ reason: 'ok' }).success, false);
    assert.equal(pres.requestResubmissionFormSchema.safeParse({ reason: 'Show working steps clearly.' }).success, true);
  });
});
