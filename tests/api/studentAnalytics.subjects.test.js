// tests/api/studentAnalytics.subjects.test.js
// Module 34 Sprint 04 — Subject Performance Breakdown & Paginated Assessment History Analytics Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const Result = src('models/Result');
const Student = src('models/Student');
const Subject = src('models/Subject');
const subjAnalytics = src('services/analytics/studentSubjectAnalytics.service');

let w;
let stuA1;
let subPhy;
let subMath;

describe('Module 34 Sprint 04 — Subject Analytics & Assessment History', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Result, Student, Subject);
  });

  after(async () => {
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    [subPhy, subMath, stuA1] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Physics', subjectCode: 'PHY34', createdBy: w.ownerA._id }),
      Subject.create({ instituteId: w.A._id, name: 'Mathematics', subjectCode: 'MAT34', createdBy: w.ownerA._id }),
      f.createStudent(w.A._id, w.a1._id, { firstName: 'Ria', lastName: 'Das', admissionNumber: 'ADM-3404' }),
    ]);

    const t1 = new Date('2026-10-10T10:00:00Z');
    const t2 = new Date('2026-11-10T10:00:00Z');

    await Result.create([
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        studentId: stuA1._id,
        subjectId: subPhy._id,
        sourceType: 'assessment',
        sourceKey: 'k1',
        title: 'Physics Midterm',
        obtainedMarks: 40,
        maximumMarks: 50,
        percentage: 80,
        passed: true,
        grade: 'A',
        status: 'published',
        publishedAt: t1,
        subjectBreakdowns: [
          {
            subjectId: subPhy._id,
            subjectName: 'Physics',
            subjectCode: 'PHY34',
            sourceType: 'assessment',
            sourceTitle: 'Physics Midterm',
            obtainedMarks: 40,
            maximumMarks: 50,
            percentage: 80,
            passed: true,
          },
        ],
        createdBy: w.ownerA._id,
        updatedBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        studentId: stuA1._id,
        sourceType: 'consolidated_term',
        sourceKey: 'k2',
        title: 'November Term',
        obtainedMarks: 70,
        maximumMarks: 100,
        percentage: 70,
        passed: true,
        grade: 'B+',
        status: 'published',
        publishedAt: t2,
        subjectBreakdowns: [
          {
            subjectId: subPhy._id,
            subjectName: 'Physics',
            subjectCode: 'PHY34',
            sourceType: 'assessment',
            sourceTitle: 'Physics Finals',
            obtainedMarks: 45,
            maximumMarks: 50,
            percentage: 90,
            passed: true,
          },
          {
            subjectId: subMath._id,
            subjectName: 'Mathematics',
            subjectCode: 'MAT34',
            sourceType: 'quiz',
            sourceTitle: 'Math Quiz',
            obtainedMarks: 25,
            maximumMarks: 50,
            percentage: 50,
            passed: true,
          },
        ],
        createdBy: w.ownerA._id,
        updatedBy: w.ownerA._id,
      },
    ]);
  });

  it('aggregates subject performance accurately and supports date & subject filters', async () => {
    const allSubjects = await subjAnalytics.getSubjectPerformance({
      instituteId: w.A._id,
      studentId: stuA1._id,
      isStaff: false,
    });
    assert.equal(allSubjects.length, 2);
    assert.equal(allSubjects[0].subjectName, 'Physics');
    assert.equal(allSubjects[0].entriesCount, 2);
    assert.equal(allSubjects[0].averagePercentage, 85); // (80 + 90) / 2
    assert.equal(allSubjects[1].subjectName, 'Mathematics');
    assert.equal(allSubjects[1].averagePercentage, 50);

    const mathOnly = await subjAnalytics.getSubjectPerformance({
      instituteId: w.A._id,
      studentId: stuA1._id,
      isStaff: false,
      filters: { subjectId: String(subMath._id) },
    });
    assert.equal(mathOnly.length, 1);
    assert.equal(mathOnly[0].subjectCode, 'MAT34');

    const novHistory = await subjAnalytics.getAssessmentHistory({
      instituteId: w.A._id,
      studentId: stuA1._id,
      isStaff: false,
      filters: { startDate: '2026-11-01T00:00:00Z' },
    });
    assert.equal(novHistory.items.length, 1);
    assert.equal(novHistory.items[0].title, 'November Term');
    assert.equal(novHistory.pagination.total, 1);
  });
});
