// Module 13 — the Course ↔ Subject relationship API: attach, reorder, edit, detach (soft), and the
// negative/security cases the spec calls out explicitly (duplicate relationship, invalid ordering,
// cross-institute subject, archive preserves history).

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Course = src('models/Course');
const Subject = src('models/Subject');
const CourseSubject = src('models/CourseSubject');

let http;
let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(Course, Subject, CourseSubject);
  http = await api.start();
});
after(async () => {
  await http.stop();
  await db.disconnect();
});
beforeEach(async () => {
  await db.clear();
  w = await build();
});

const post = (path, as, body = {}) => http.post(`/api/courses${path}`, { as, body });
const patch = (path, as, body = {}) => http.patch(`/api/courses${path}`, { as, body });
const get = (path, as) => http.get(`/api/courses${path}`, { as });

const makeCourse = async (as, code) => (await post('', as, { name: `Course ${code}`, courseCode: code })).body.data.course;
const makeSubjectAs = async (as, code) =>
  (await http.post('/api/subjects', { as, body: { name: `Subject ${code}`, subjectCode: code } })).body.data.subject;

describe('attach, list, reorder, detach', () => {
  test('attach two subjects, they land in order, the syllabus lists them that way', async () => {
    const course = await makeCourse(w.ownerA, 'C1');
    const phy = await makeSubjectAs(w.ownerA, 'PHY');
    const chem = await makeSubjectAs(w.ownerA, 'CHEM');

    const a1 = await post(`/${course.id}/subjects`, w.ownerA, { subjectId: phy.id });
    assert.equal(a1.status, 201);
    assert.equal(a1.body.data.link.order, 1);

    const a2 = await post(`/${course.id}/subjects`, w.ownerA, { subjectId: chem.id });
    assert.equal(a2.body.data.link.order, 2);

    const list = await get(`/${course.id}/subjects`, w.ownerA);
    assert.equal(list.status, 200);
    assert.deepEqual(list.body.data.subjects.map((s) => s.subject.subjectCode), ['PHY', 'CHEM']);
  });

  test('duplicate relationship (same course + subject, already active) is rejected (409)', async () => {
    const course = await makeCourse(w.ownerA, 'C2');
    const phy = await makeSubjectAs(w.ownerA, 'PHY2');
    assert.equal((await post(`/${course.id}/subjects`, w.ownerA, { subjectId: phy.id })).status, 201);
    const dup = await post(`/${course.id}/subjects`, w.ownerA, { subjectId: phy.id });
    assert.equal(dup.status, 409);
  });

  test('attaching a subject at a position already taken is rejected (409), not silently reordered', async () => {
    const course = await makeCourse(w.ownerA, 'C3');
    const a = await makeSubjectAs(w.ownerA, 'A3');
    const b = await makeSubjectAs(w.ownerA, 'B3');
    await post(`/${course.id}/subjects`, w.ownerA, { subjectId: a.id, order: 1 });
    const clash = await post(`/${course.id}/subjects`, w.ownerA, { subjectId: b.id, order: 1 });
    assert.equal(clash.status, 409);
  });

  test('reorder requires naming exactly the course\'s current active subjects — a partial or foreign list is rejected', async () => {
    const course = await makeCourse(w.ownerA, 'C4');
    const a = await makeSubjectAs(w.ownerA, 'A4');
    const b = await makeSubjectAs(w.ownerA, 'B4');
    await post(`/${course.id}/subjects`, w.ownerA, { subjectId: a.id });
    await post(`/${course.id}/subjects`, w.ownerA, { subjectId: b.id });

    const partial = await patch(`/${course.id}/subjects/reorder`, w.ownerA, { order: [a.id] });
    assert.equal(partial.status, 409);

    const foreign = await patch(`/${course.id}/subjects/reorder`, w.ownerA, { order: [a.id, '64b64b64b64b64b64b64b64b'] });
    assert.equal(foreign.status, 409);

    const swapped = await patch(`/${course.id}/subjects/reorder`, w.ownerA, { order: [b.id, a.id] });
    assert.equal(swapped.status, 200);
    assert.deepEqual(swapped.body.data.subjects.map((s) => s.subject.id), [b.id, a.id]);
  });

  test('detach is soft: the link is archived, not deleted, and can be re-attached as a fresh active link', async () => {
    const course = await makeCourse(w.ownerA, 'C5');
    const phy = await makeSubjectAs(w.ownerA, 'PHY5');
    const attached = await post(`/${course.id}/subjects`, w.ownerA, { subjectId: phy.id });
    const linkId = attached.body.data.link.id;

    const detached = await post(`/${course.id}/subjects/${linkId}/detach`, w.ownerA, { reason: 'Dropped from syllabus' });
    assert.equal(detached.status, 200);
    assert.equal(detached.body.data.link.status, 'archived');

    // history preserved — never deleted
    const row = await CourseSubject.findById(linkId).byTenant(w.A._id).lean();
    assert.ok(row);
    assert.equal(row.status, 'archived');

    // the syllabus no longer lists it
    assert.deepEqual((await get(`/${course.id}/subjects`, w.ownerA)).body.data.subjects, []);

    // re-attaching the same pair creates a fresh active link (reusing the archived row), not a duplicate error
    const reattached = await post(`/${course.id}/subjects`, w.ownerA, { subjectId: phy.id });
    assert.equal(reattached.status, 201);
    assert.equal(reattached.body.data.link.status, 'active');
  });

  test('an archived subject cannot be attached to a course', async () => {
    const course = await makeCourse(w.ownerA, 'C6');
    const phy = await makeSubjectAs(w.ownerA, 'PHY6');
    await http.post(`/api/subjects/${phy.id}/archive`, { as: w.ownerA, body: {} });
    const res = await post(`/${course.id}/subjects`, w.ownerA, { subjectId: phy.id });
    assert.equal(res.status, 409);
  });

  test('a subject from another institute cannot be attached (404 on the subject lookup, no cross-tenant leak)', async () => {
    const course = await makeCourse(w.ownerA, 'C7');
    const foreignSubject = await makeSubjectAs(w.ownerB, 'FOREIGN');
    const res = await post(`/${course.id}/subjects`, w.ownerA, { subjectId: foreignSubject.id });
    assert.equal(res.status, 404);
  });

  test('a branch administrator cannot manage subjects on the catalog (read-only)', async () => {
    const course = await makeCourse(w.ownerA, 'C8');
    const phy = await makeSubjectAs(w.ownerA, 'PHY8');
    assert.equal((await post(`/${course.id}/subjects`, w.adminA1, { subjectId: phy.id })).status, 403);
  });
});
