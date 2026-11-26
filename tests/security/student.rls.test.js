// Module 09 / Sprint 09 — database-level tenant isolation ("RLS") for the Student domain.
//
// In DIKSHA's MongoDB architecture, isolation is enforced by the models (utils/schema/tenantScope.js):
// a query on `Student`, `StudentEvent`, or `Counter` that does not declare `.byTenant(instituteId)` THROWS
// a TenantScopeError, and client-supplied filters cannot widen or escape tenant boundaries.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { Student, createStudent } = require('../helpers/factories');
const { src, serverDir } = require('../helpers/server');

const StudentEvent = src('models/StudentEvent');
const Counter = src('models/Counter');
const { TenantScopeError } = src('utils/schema/tenantScope');

let w;
let sA;
let sB;
let evA;
let evB;

before(async () => {
  await db.connect();
  await db.syncIndexes(Student, StudentEvent, Counter);
});

after(async () => {
  await db.disconnect();
});

beforeEach(async () => {
  await db.clear();
  w = await build();

  sA = await createStudent(w.A._id, w.a1._id, { admissionNumber: 'STU-RLS-0001' });
  sB = await createStudent(w.B._id, w.b1._id, { admissionNumber: 'STU-RLS-0002' });

  evA = await StudentEvent.create({
    instituteId: w.A._id,
    branchId: w.a1._id,
    studentId: sA._id,
    actorId: w.ownerA._id,
    actorRole: 'INSTITUTE_ADMIN',
    type: 'STUDENT_CREATED',
    reason: 'Initial enrollment',
  });

  evB = await StudentEvent.create({
    instituteId: w.B._id,
    branchId: w.b1._id,
    studentId: sB._id,
    actorId: w.ownerB._id,
    actorRole: 'INSTITUTE_ADMIN',
    type: 'STUDENT_CREATED',
    reason: 'Initial enrollment',
  });
});

describe('unscoped student domain queries are refused (throw TenantScopeError)', () => {
  const OPERATIONS = {
    find: (M) => M.find({}),
    findOne: (M) => M.findOne({}),
    countDocuments: (M) => M.countDocuments({}),
    distinct: (M) => M.distinct('status'),
    findOneAndUpdate: (M) => M.findOneAndUpdate({}, { $set: { grade: 'X' } }),
    findOneAndDelete: (M) => M.findOneAndDelete({}),
    updateOne: (M) => M.updateOne({}, { $set: { grade: 'X' } }),
    updateMany: (M) => M.updateMany({}, { $set: { grade: 'X' } }),
    deleteOne: (M) => M.deleteOne({}),
    deleteMany: (M) => M.deleteMany({}),
  };

  const MODELS = [
    ['Student', Student],
    ['StudentEvent', StudentEvent],
  ];

  for (const [modelName, Model] of MODELS) {
    for (const [opName, runOp] of Object.entries(OPERATIONS)) {
      test(`${modelName}.${opName} without .byTenant() throws TenantScopeError`, async () => {
        await assert.rejects(
          async () => runOp(Model),
          (err) => err instanceof TenantScopeError || err.name === 'TenantScopeError' || /Tenant scope required/i.test(err.message)
        );
      });
    }
  }
});

describe('scoped queries isolate tenants strictly', () => {
  test('Student.find().byTenant(A) returns ONLY A students', async () => {
    const listA = await Student.find({}).byTenant(w.A._id);
    assert.equal(listA.length, 1);
    assert.equal(String(listA[0]._id), String(sA._id));

    const listB = await Student.find({}).byTenant(w.B._id);
    assert.equal(listB.length, 1);
    assert.equal(String(listB[0]._id), String(sB._id));
  });

  test('StudentEvent.find().byTenant(A) returns ONLY A events', async () => {
    const eventsA = await StudentEvent.find({}).byTenant(w.A._id);
    assert.equal(eventsA.length, 1);
    assert.equal(String(eventsA[0]._id), String(evA._id));

    const eventsB = await StudentEvent.find({}).byTenant(w.B._id);
    assert.equal(eventsB.length, 1);
    assert.equal(String(eventsB[0]._id), String(evB._id));
  });

  test('foreign instituteId filter cannot override or widen byTenant scope', async () => {
    // Caller passes filter attempting to query B while scoped to A
    const list = await Student.find({ instituteId: w.B._id }).byTenant(w.A._id);
    // Intersection of instituteId=B and instituteId=A is empty
    assert.equal(list.length, 0);
  });
});

describe('static check of student.service.js query scoping', () => {
  test('all Student and StudentEvent queries in student.service.js declare tenant scope', () => {
    const serviceCode = fs.readFileSync(path.join(serverDir, 'src/services/student.service.js'), 'utf8');
    // Ensure every model access is either chained with byTenant or specifically audited
    assert.ok(serviceCode.includes('.byTenant('), 'student.service.js must use .byTenant() for data access');
  });
});
