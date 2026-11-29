// tests/unit/fee.model.test.js
// Unit tests for Module 36 Sprint 2: minor-unit integer math, Mongoose schemas, indexes & FEE RBAC matrix.

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { src, serverRequire } = require('../helpers/server');

const mongoose = serverRequire('mongoose');
const FeeStructure = src('models/FeeStructure');
const StudentFee = src('models/StudentFee');
const FeeInstallment = src('models/FeeInstallment');
const FeeAdjustment = src('models/FeeAdjustment');
const calc = src('fees/calculations');
const { ROLES } = src('authorization/roles');
const {
  PERMISSIONS,
  FEE,
  FEE_PERMISSIONS,
  roleHasPermission,
} = src('authorization/permissions');

const oid = () => new mongoose.Types.ObjectId();

describe('Module 36 Sprint 2 — Minor-Unit Fee Calculations, Schemas & RBAC', () => {
  test('integer minor-unit arithmetic splits installments accurately without floating drift', () => {
    assert.equal(calc.toMinorUnits(1250.5), 125050);
    assert.equal(calc.fromMinorUnits(125050), 1250.5);

    const shares = calc.allocateEqualInstallments(10000, 3);
    assert.deepEqual(shares, [3334, 3333, 3333]);
    assert.equal(shares.reduce((a, b) => a + b, 0), 10000);

    // 10.5% percentage calculation in integer minor units, capped at base when requested
    assert.equal(calc.computePercentageMinor(10000, 10.5), 1050);
    assert.equal(calc.computePercentageMinor(5000, 100, { capAtBase: true }), 5000);

    // StudentFee balance derivation
    const balanced = calc.computeStudentFeeBalances({
      originalAmountMinor: 50000,
      concessionAmountMinor: 5000,
      penaltyAmountMinor: 1000,
      waivedPenaltyMinor: 400,
      paidAmountMinor: 20000,
      hasOverdueInstallment: false,
    });
    assert.equal(balanced.netPenaltyMinor, 600);
    assert.equal(balanced.payableAmountMinor, 45600);
    assert.equal(balanced.outstandingAmountMinor, 25600);
    assert.equal(balanced.status, 'partially_paid');
  });

  test('validates FeeStructure, StudentFee, FeeInstallment, FeeAdjustment schemas, tenantScope & indexes', async () => {
    for (const Model of [FeeStructure, StudentFee, FeeInstallment, FeeAdjustment]) {
      assert.equal(typeof Model.schema.query.byTenant, 'function');
      await assert.rejects(() => Model.find({}), /tenant|instituteId/i);
    }

    const fsIdx = FeeStructure.schema.indexes();
    assert.ok(fsIdx.some(([f, o]) => o?.unique && f.instituteId && f.structureCode));

    const sfIdx = StudentFee.schema.indexes();
    assert.ok(sfIdx.some(([f, o]) => o?.unique && f.instituteId && f.studentId && f.feeStructureId && f.academicSessionId));

    const fiIdx = FeeInstallment.schema.indexes();
    assert.ok(fiIdx.some(([f, o]) => o?.unique && f.instituteId && f.studentFeeId && f.installmentNumber));

    const faIdx = FeeAdjustment.schema.indexes();
    assert.ok(faIdx.some(([f, o]) => o?.unique && f.instituteId && f.idempotencyKey));

    // Integer validation prevents fractional minor units in DB schema
    const badStructure = new FeeStructure({
      instituteId: oid(),
      academicSessionId: oid(),
      name: 'Invalid Fractional Structure',
      structureCode: 'BAD_FRAC',
      components: [{ componentType: 'tuition', label: 'Tuition', amountMinor: 10.5 }],
      totalAmountMinor: 10.5,
      mandatoryAmountMinor: 10.5,
      createdBy: oid(),
    });
    const err = badStructure.validateSync();
    assert.ok(err);
    assert.ok(err.errors.totalAmountMinor);
  });

  test('FEE RBAC blocks Tutor & SuperAdmin completely, separates approval to Owner, and restricts Student/Parent to read_own', () => {
    assert.equal(FEE_PERMISSIONS.length, 9);

    for (const perm of FEE_PERMISSIONS) {
      assert.equal(roleHasPermission(ROLES.TUTOR, perm), false, `Tutor must not hold ${perm}`);
      assert.equal(roleHasPermission(ROLES.SUPER_ADMIN, perm), false, `SuperAdmin must not hold ${perm}`);
    }

    assert.equal(roleHasPermission(ROLES.INSTITUTE_ADMIN, PERMISSIONS.FEE_CONCESSION_APPROVE), true);
    assert.equal(roleHasPermission(ROLES.BRANCH_ADMIN, PERMISSIONS.FEE_CONCESSION_APPROVE), false);
    assert.equal(roleHasPermission(ROLES.BRANCH_ADMIN, PERMISSIONS.FEE_CONCESSION_REQUEST), true);

    assert.equal(roleHasPermission(ROLES.STUDENT, FEE.FEE_READ_OWN), true);
    assert.equal(roleHasPermission(ROLES.PARENT, FEE.FEE_READ_OWN), true);
    assert.equal(roleHasPermission(ROLES.STUDENT, FEE.FEE_READ), false);
    assert.equal(roleHasPermission(ROLES.PARENT, FEE.FEE_ASSIGN), false);
  });
});
