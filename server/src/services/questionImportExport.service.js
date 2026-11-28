// server/src/services/questionImportExport.service.js
// Validated Bulk Question Import (.json / .csv) & Safe Bulk Export with CSV Injection Protection (Module 26).

const Course = require('../models/Course');
const Question = require('../models/Question');
const {
  QUESTION_TYPES,
  OPTION_BASED_TYPES,
  DIFFICULTY_LEVELS,
  QUESTION_STATUSES,
  computeDuplicateSignature,
} = Question;
const QuestionBank = require('../models/QuestionBank');
const QuestionBankItem = require('../models/QuestionBankItem');
const Subject = require('../models/Subject');
const { PERMISSIONS, roleHasPermission } = require('../authorization/permissions');
const { ROLES } = require('../authorization/roles');
const AppError = require('../utils/AppError');
const accessSvc = require('./questionBankAccess.service');
const questionService = require('./question.service');
const { bulkImportItemSchema } = require('../validators/questionBank.validator');

const MAX_IMPORT_ROWS = 200;
const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const csvEscape = (raw) => {
  const str = raw === null || raw === undefined ? '' : String(raw);
  const safe = FORMULA_PREFIX_RE.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
};

const parseCsvRows = (text) => {
  const clean = String(text || '').replace(/^\uFEFF/, '');
  if (!clean.trim()) return [];
  if (clean.includes('\0')) {
    throw AppError.badRequest('Uploaded CSV file contains invalid null bytes.', { code: 'MALFORMED_IMPORT_FILE' });
  }

  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i += 1;
      row.push(field.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (inQuotes) {
    throw AppError.badRequest('Malformed CSV file: unterminated quoted string.', { code: 'MALFORMED_IMPORT_FILE' });
  }
  row.push(field.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
};

const parseCsvQuestionFile = (bufferText) => {
  const matrix = parseCsvRows(bufferText);
  if (matrix.length < 2) {
    throw AppError.badRequest('CSV file must include a header row and at least one question row.', {
      code: 'EMPTY_IMPORT',
    });
  }

  const headers = matrix[0].map((h) => String(h || '').trim().toLowerCase().replace(/\s+/g, ''));
  const dataRows = matrix.slice(1);
  if (dataRows.length > MAX_IMPORT_ROWS) {
    throw AppError.badRequest(`CSV import exceeds the limit of ${MAX_IMPORT_ROWS} questions per batch.`, {
      code: 'IMPORT_LIMIT_EXCEEDED',
    });
  }

  const pick = (record, keys) => {
    for (const k of keys) {
      if (record[k] !== undefined && record[k] !== '') return record[k];
    }
    return '';
  };

  return dataRows.map((cells) => {
    const rec = {};
    headers.forEach((h, idx) => {
      rec[h] = cells[idx] !== undefined ? cells[idx] : '';
    });

    const questionType = String(pick(rec, ['questiontype', 'type']) || 'single_choice').toLowerCase();
    const questionText = pick(rec, ['questiontext', 'question', 'prompt', 'stem']);
    const difficultyRaw = String(pick(rec, ['difficulty']) || 'medium').toLowerCase();
    const statusRaw = String(pick(rec, ['status']) || '').toLowerCase();

    const optSlots = [
      { id: 'opt_1', letter: 'a', val: pick(rec, ['optiona', 'option1', 'opt_1', 'a']) },
      { id: 'opt_2', letter: 'b', val: pick(rec, ['optionb', 'option2', 'opt_2', 'b']) },
      { id: 'opt_3', letter: 'c', val: pick(rec, ['optionc', 'option3', 'opt_3', 'c']) },
      { id: 'opt_4', letter: 'd', val: pick(rec, ['optiond', 'option4', 'opt_4', 'd']) },
      { id: 'opt_5', letter: 'e', val: pick(rec, ['optione', 'option5', 'opt_5', 'e']) },
    ];

    const options = optSlots
      .filter((s) => s.val !== '')
      .map((s, idx) => ({
        optionId: questionType === 'true_false' ? (idx === 0 ? 'opt_true' : 'opt_false') : s.id,
        text: s.val,
        order: idx + 1,
      }));

    const rawAnswer = pick(rec, ['correctoptions', 'correctoptionids', 'answer', 'answerkey', 'correct']);
    const answerTokens = rawAnswer
      ? rawAnswer
          .split(/[;|,]/)
          .map((x) => x.trim())
          .filter(Boolean)
      : [];

    let answerKey = {};
    if (questionType === 'true_false') {
      const mapped = answerTokens.map((tok) => {
        const lower = tok.toLowerCase();
        if (['true', 't', '1', 'a', 'opt_true'].includes(lower)) return 'opt_true';
        if (['false', 'f', '2', 'b', 'opt_false'].includes(lower)) return 'opt_false';
        return tok;
      });
      answerKey = { correctOptionIds: mapped };
    } else if (OPTION_BASED_TYPES.has(questionType)) {
      const letterMap = { a: 'opt_1', b: 'opt_2', c: 'opt_3', d: 'opt_4', e: 'opt_5', 1: 'opt_1', 2: 'opt_2', 3: 'opt_3', 4: 'opt_4', 5: 'opt_5' };
      const mapped = answerTokens.map((tok) => letterMap[tok.toLowerCase()] || tok);
      answerKey = { correctOptionIds: mapped };
    } else {
      const acceptedRaw = pick(rec, ['acceptedanswers', 'correctoptions', 'answer', 'answerkey']);
      const acceptedAnswers = acceptedRaw
        ? acceptedRaw
            .split(/[;|]/)
            .map((x) => x.trim())
            .filter(Boolean)
        : [];
      answerKey = {
        acceptedAnswers,
        caseSensitive: String(pick(rec, ['casesensitive'])).toLowerCase() === 'true',
        sampleAnswer: pick(rec, ['sampleanswer', 'modelanswer']),
        rubric: pick(rec, ['rubric']),
      };
    }

    const tagsRaw = pick(rec, ['tags', 'tag']);
    const tags = tagsRaw
      ? tagsRaw
          .split(/[;|,]/)
          .map((x) => x.trim())
          .filter(Boolean)
      : [];

    const chapterNumRaw = pick(rec, ['chapternumber', 'chapter']);
    const item = {
      questionType,
      questionText,
      options,
      answerKey,
      explanation: pick(rec, ['explanation', 'solution']),
      difficulty: DIFFICULTY_LEVELS.includes(difficultyRaw) ? difficultyRaw : difficultyRaw,
      marks: pick(rec, ['marks']) !== '' ? Number(pick(rec, ['marks'])) : 1,
      negativeMarks: pick(rec, ['negativemarks']) !== '' ? Number(pick(rec, ['negativemarks'])) : 0,
      partialMarkingAllowed: String(pick(rec, ['partialmarkingallowed', 'partialmarking'])).toLowerCase() === 'true',
      subjectCode: pick(rec, ['subjectcode']) || undefined,
      courseCode: pick(rec, ['coursecode']) || undefined,
      subjectId: pick(rec, ['subjectid']) || undefined,
      courseId: pick(rec, ['courseid']) || undefined,
      academicSessionId: pick(rec, ['academicsessionid']) || undefined,
      branchId: pick(rec, ['branchid']) || undefined,
      chapterNumber: chapterNumRaw !== '' ? Number(chapterNumRaw) : undefined,
      chapterTitle: pick(rec, ['chaptertitle']) || '',
      topic: pick(rec, ['topic']) || '',
      learningOutcome: pick(rec, ['learningoutcome']) || '',
      tags,
    };
    if (statusRaw) item.status = statusRaw;
    return item;
  });
};

const bulkImportQuestions = async ({
  access,
  questions: rawQuestions = [],
  duplicateMode = 'skip',
  questionBankId = null,
  defaultStatus = QUESTION_STATUSES.DRAFT,
  dryRun = false,
}) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.QUESTION_IMPORT)) {
    throw AppError.forbidden('Your role does not have permission to bulk import questions.');
  }
  if (!Array.isArray(rawQuestions) || rawQuestions.length === 0) {
    throw AppError.badRequest('Provide at least 1 question to import.', { code: 'EMPTY_IMPORT' });
  }
  if (rawQuestions.length > MAX_IMPORT_ROWS) {
    throw AppError.badRequest(`Cannot import more than ${MAX_IMPORT_ROWS} questions in one batch.`, {
      code: 'IMPORT_LIMIT_EXCEEDED',
    });
  }

  const ctx = await accessSvc.resolveQuestionBankActorContext(access);
  if (access.role === ROLES.TUTOR && !ctx.tutor) {
    throw AppError.forbidden('Your tutor profile is inactive or unlinked.');
  }

  let targetBank = null;
  if (questionBankId) {
    targetBank = await QuestionBank.findOne({ _id: questionBankId, status: 'active' }).byTenant(instituteId);
    if (!targetBank) {
      throw AppError.notFound('Target question bank not found or archived.');
    }
    await accessSvc.assertCanMutateBank({
      access,
      ctx,
      bank: targetBank,
      permission: PERMISSIONS.QUESTION_BANK_MANAGE_ITEMS,
    });
  }

  const [subjects, courses] = await Promise.all([
    Subject.find({ archivedAt: null }).byTenant(instituteId).select('_id subjectCode name').lean(),
    Course.find({ archivedAt: null }).byTenant(instituteId).select('_id courseCode name').lean(),
  ]);
  const subjectByCode = new Map(subjects.filter((s) => s.subjectCode).map((s) => [s.subjectCode.toUpperCase(), String(s._id)]));
  const courseByCode = new Map(courses.filter((c) => c.courseCode).map((c) => [c.courseCode.toUpperCase(), String(c._id)]));

  const normalizedRows = [];
  const rowErrors = [];

  for (let i = 0; i < rawQuestions.length; i += 1) {
    const rowNumber = i + 1;
    const parsedItem = bulkImportItemSchema.safeParse(rawQuestions[i]);
    if (!parsedItem.success) {
      rowErrors.push({
        rowNumber,
        code: 'VALIDATION_ERROR',
        message: parsedItem.error.issues.map((iss) => `${iss.path.join('.') || 'row'}: ${iss.message}`).join('; '),
      });
      continue;
    }

    const item = { ...parsedItem.data };
    if (!item.subjectId && item.subjectCode) {
      const resolvedSubj = subjectByCode.get(String(item.subjectCode).trim().toUpperCase());
      if (!resolvedSubj) {
        rowErrors.push({ rowNumber, code: 'INVALID_ACADEMIC_REFERENCE', message: `Subject code "${item.subjectCode}" not found.` });
        continue;
      }
      item.subjectId = resolvedSubj;
    }
    if (!item.courseId && item.courseCode) {
      const resolvedCourse = courseByCode.get(String(item.courseCode).trim().toUpperCase());
      if (!resolvedCourse) {
        rowErrors.push({ rowNumber, code: 'INVALID_ACADEMIC_REFERENCE', message: `Course code "${item.courseCode}" not found.` });
        continue;
      }
      item.courseId = resolvedCourse;
    }

    const normalizedOptions = questionService.normalizeOptionsInput(item.questionType, item.options);
    const normalizedKey = questionService.normalizeAnswerKeyInput(item.questionType, item.answerKey, normalizedOptions);

    try {
      await accessSvc.validateAcademicAndFileReferences({
        access,
        ctx,
        payload: { ...item, options: normalizedOptions, attachmentFileIds: [] },
      });
    } catch (err) {
      rowErrors.push({ rowNumber, code: err.code || 'VALIDATION_ERROR', message: err.message });
      continue;
    }

    const candidateDoc = new Question({
      instituteId,
      branchId: item.branchId || null,
      academicSessionId: item.academicSessionId || null,
      courseId: item.courseId || null,
      subjectId: item.subjectId || null,
      chapterNumber: item.chapterNumber ?? null,
      chapterTitle: item.chapterTitle || '',
      topic: item.topic || '',
      learningOutcome: item.learningOutcome || '',
      questionType: item.questionType,
      questionText: item.questionText,
      options: normalizedOptions,
      typeConfig: item.typeConfig || {},
      answerKey: normalizedKey,
      explanation: item.explanation || '',
      difficulty: item.difficulty || 'medium',
      marks: item.marks ?? 1,
      negativeMarks: item.negativeMarks ?? 0,
      partialMarkingAllowed: Boolean(item.partialMarkingAllowed),
      tags: item.tags || [],
      status: item.status || defaultStatus || QUESTION_STATUSES.DRAFT,
      version: 1,
      createdBy: access.userId,
      updatedBy: access.userId,
    });

    const valErr = candidateDoc.validateSync();
    if (valErr) {
      const details = Object.values(valErr.errors || {}).map((e) => e.message).join('; ');
      rowErrors.push({ rowNumber, code: 'VALIDATION_ERROR', message: details || valErr.message });
      continue;
    }

    const sig = computeDuplicateSignature({
      subjectId: candidateDoc.subjectId,
      questionType: candidateDoc.questionType,
      questionText: candidateDoc.questionText,
      options: candidateDoc.options,
    });

    normalizedRows.push({ rowNumber, doc: candidateDoc, duplicateSignature: sig });
  }

  // Detect duplicates both against DB and within the uploaded file
  const sigs = [...new Set(normalizedRows.map((r) => r.duplicateSignature))];
  const existingDups = sigs.length
    ? await Question.find({ duplicateSignature: { $in: sigs }, status: { $ne: QUESTION_STATUSES.ARCHIVED } })
        .byTenant(instituteId)
        .select('duplicateSignature _id')
        .lean()
    : [];
  const existingSigSet = new Set(existingDups.map((d) => d.duplicateSignature));
  const seenInBatch = new Set();

  const toInsert = [];
  const duplicateRows = [];

  for (const row of normalizedRows) {
    const isDup = existingSigSet.has(row.duplicateSignature) || seenInBatch.has(row.duplicateSignature);
    seenInBatch.add(row.duplicateSignature);

    if (isDup && duplicateMode === 'fail') {
      duplicateRows.push({
        rowNumber: row.rowNumber,
        questionText: row.doc.questionText.slice(0, 80),
      });
    } else if (isDup && duplicateMode === 'skip') {
      duplicateRows.push({
        rowNumber: row.rowNumber,
        questionText: row.doc.questionText.slice(0, 80),
        skipped: true,
      });
    } else {
      toInsert.push(row);
    }
  }

  if (duplicateMode === 'fail' && duplicateRows.length > 0) {
    throw AppError.conflict(`Import aborted: ${duplicateRows.length} duplicate question(s) detected.`, {
      code: 'DUPLICATE_QUESTION',
      details: { duplicates: duplicateRows },
    });
  }

  if (dryRun) {
    return {
      dryRun: true,
      totalRows: rawQuestions.length,
      validCount: toInsert.length,
      skippedDuplicatesCount: duplicateRows.length,
      failedCount: rowErrors.length,
      errors: rowErrors,
      duplicates: duplicateRows,
      preview: toInsert.slice(0, 10).map((r) => ({
        rowNumber: r.rowNumber,
        questionType: r.doc.questionType,
        questionText: r.doc.questionText,
        difficulty: r.doc.difficulty,
        marks: r.doc.marks,
        status: r.doc.status,
      })),
    };
  }

  if (toInsert.length === 0 && rowErrors.length > 0) {
    throw AppError.badRequest('All rows in the import batch failed validation.', {
      code: 'IMPORT_VALIDATION_FAILED',
      details: { errors: rowErrors.slice(0, 25) },
    });
  }

  const importedIds = [];
  for (const entry of toInsert) {
    await entry.doc.save();
    await questionService.recordQuestionVersion({
      instituteId,
      question: entry.doc,
      changeType: 'created',
      changeNote: 'Bulk question import (v1)',
      changedBy: access.userId,
    });
    importedIds.push(String(entry.doc._id));
  }

  if (targetBank && importedIds.length > 0) {
    const currentCount = await QuestionBankItem.countDocuments({ questionBankId: targetBank._id }).byTenant(instituteId);
    for (let idx = 0; idx < importedIds.length; idx += 1) {
      await QuestionBankItem.create({
        instituteId,
        questionBankId: targetBank._id,
        questionId: importedIds[idx],
        order: currentCount + idx + 1,
        addedBy: access.userId,
      });
    }
    await QuestionBank.updateOne(
      { _id: targetBank._id },
      { $set: { questionCount: currentCount + importedIds.length, updatedBy: access.userId } }
    ).byTenant(instituteId);
  }

  return {
    dryRun: false,
    totalRows: rawQuestions.length,
    importedCount: importedIds.length,
    skippedCount: duplicateRows.length,
    failedCount: rowErrors.length,
    importedIds,
    errors: rowErrors,
  };
};

const bulkImportFromUploadedFile = async ({ access, file, options = {} }) => {
  if (!file || !Buffer.isBuffer(file.buffer)) {
    throw AppError.badRequest('Upload a valid .json or .csv file.', { code: 'IMPORT_FILE_REQUIRED' });
  }
  const original = String(file.originalname || '').toLowerCase();
  const isJsonExt = original.endsWith('.json');
  const isCsvExt = original.endsWith('.csv');

  if (!isJsonExt && !isCsvExt) {
    throw AppError.badRequest('Only .json and .csv files are supported for bulk question import.', {
      code: 'UNSUPPORTED_IMPORT_FORMAT',
    });
  }

  const text = file.buffer.toString('utf8');

  let parsedQuestions = [];
  if (isJsonExt) {
    let parsedJson;
    try {
      parsedJson = JSON.parse(text);
    } catch {
      throw AppError.badRequest('Uploaded JSON file is malformed.', { code: 'MALFORMED_IMPORT_FILE' });
    }
    parsedQuestions = Array.isArray(parsedJson) ? parsedJson : parsedJson?.questions;
    if (!Array.isArray(parsedQuestions)) {
      throw AppError.badRequest('JSON import must contain an array or a `{ "questions": [...] }` object.', {
        code: 'MALFORMED_IMPORT_FILE',
      });
    }
  } else {
    parsedQuestions = parseCsvQuestionFile(text);
  }

  return bulkImportQuestions({
    access,
    questions: parsedQuestions,
    duplicateMode: options.duplicateMode || 'skip',
    questionBankId: options.questionBankId || null,
    defaultStatus: options.defaultStatus || QUESTION_STATUSES.DRAFT,
    dryRun: Boolean(options.dryRun === true || options.dryRun === 'true'),
  });
};

const exportQuestions = async ({ access, query }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.QUESTION_EXPORT)) {
    throw AppError.forbidden('Your role does not have permission to export questions.');
  }

  const ctx = await accessSvc.resolveQuestionBankActorContext(access);
  const scopeFilter = accessSvc.buildQuestionReadScopeFilter({ ctx });
  const andConditions = [scopeFilter];

  if (query.status) andConditions.push({ status: query.status });
  if (query.subjectId) andConditions.push({ subjectId: query.subjectId });
  if (query.courseId) andConditions.push({ courseId: query.courseId });
  if (query.academicSessionId) andConditions.push({ academicSessionId: query.academicSessionId });
  if (query.branchId) {
    if (ctx.role === ROLES.BRANCH_ADMIN && !ctx.branchGrants.has(String(query.branchId))) {
      throw AppError.forbidden('Requested branch is outside your assigned scope.');
    }
    andConditions.push({ branchId: query.branchId });
  }
  if (query.chapterNumber !== undefined) andConditions.push({ chapterNumber: query.chapterNumber });
  if (query.difficulty) andConditions.push({ difficulty: query.difficulty });
  if (query.questionType) andConditions.push({ questionType: query.questionType });
  if (query.questionBankId) {
    const bank = await QuestionBank.findOne({ _id: query.questionBankId }).byTenant(instituteId).lean();
    if (!bank || !accessSvc.canActorReadBank({ access, ctx, bank })) {
      throw AppError.notFound('Question bank not found.');
    }
    const items = await QuestionBankItem.find({ questionBankId: bank._id }).byTenant(instituteId).select('questionId').lean();
    andConditions.push({ _id: { $in: items.map((i) => i.questionId) } });
  }
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), 'i');
    andConditions.push({
      $or: [{ questionText: pattern }, { chapterTitle: pattern }, { topic: pattern }, { tags: pattern }],
    });
  }

  const filter = andConditions.length === 1 ? andConditions[0] : { $and: andConditions };
  const limit = Math.min(500, Number(query.limit) || 200);
  const includeAnswerKey = query.includeAnswerKey !== false;

  const docs = await Question.find(filter)
    .byTenant(instituteId)
    .select(includeAnswerKey ? '+answerKey +explanation' : '')
    .sort({ createdAt: -1 })
    .limit(limit);

  const hydrated = await questionService.hydrateQuestions(instituteId, docs, access, ctx, { includeAnswerKey });
  const format = query.format === 'csv' ? 'csv' : 'json';

  if (format === 'json') {
    const payload = hydrated.map((q) => ({
      questionType: q.questionType,
      questionText: q.questionText,
      options: (q.options || []).map((o) => ({ optionId: o.optionId, text: o.text, order: o.order })),
      ...(q.answerKey ? { answerKey: q.answerKey } : {}),
      ...(q.explanation !== undefined ? { explanation: q.explanation } : {}),
      difficulty: q.difficulty,
      marks: q.marks,
      negativeMarks: q.negativeMarks || 0,
      partialMarkingAllowed: Boolean(q.partialMarkingAllowed),
      subjectCode: q.subject?.subjectCode || undefined,
      courseCode: q.course?.courseCode || undefined,
      chapterNumber: q.chapterNumber ?? undefined,
      chapterTitle: q.chapterTitle || '',
      topic: q.topic || '',
      learningOutcome: q.learningOutcome || '',
      tags: q.tags || [],
      status: q.status,
      version: q.version,
    }));

    return {
      format: 'json',
      contentType: 'application/json; charset=utf-8',
      filename: `diksha-questions-${new Date().toISOString().slice(0, 10)}.json`,
      body: JSON.stringify({ exportedAt: new Date().toISOString(), count: payload.length, questions: payload }, null, 2),
      count: payload.length,
    };
  }

  const csvHeaders = [
    'questionType',
    'questionText',
    'optionA',
    'optionB',
    'optionC',
    'optionD',
    'optionE',
    ...(includeAnswerKey ? ['correctOptions', 'explanation'] : []),
    'difficulty',
    'marks',
    'negativeMarks',
    'subjectCode',
    'courseCode',
    'chapterNumber',
    'chapterTitle',
    'topic',
    'learningOutcome',
    'tags',
    'status',
  ];

  const csvLines = [csvHeaders.join(',')];
  for (const q of hydrated) {
    const opts = q.options || [];
    let correctStr = '';
    if (includeAnswerKey && q.answerKey) {
      if (OPTION_BASED_TYPES.has(q.questionType)) {
        correctStr = (q.answerKey.correctOptionIds || []).join(';');
      } else if (q.answerKey.acceptedAnswers?.length) {
        correctStr = q.answerKey.acceptedAnswers.join(';');
      } else if (q.answerKey.sampleAnswer) {
        correctStr = q.answerKey.sampleAnswer;
      }
    }

    const row = [
      csvEscape(q.questionType),
      csvEscape(q.questionText),
      csvEscape(opts[0]?.text || ''),
      csvEscape(opts[1]?.text || ''),
      csvEscape(opts[2]?.text || ''),
      csvEscape(opts[3]?.text || ''),
      csvEscape(opts[4]?.text || ''),
      ...(includeAnswerKey ? [csvEscape(correctStr), csvEscape(q.explanation || '')] : []),
      csvEscape(q.difficulty),
      csvEscape(q.marks),
      csvEscape(q.negativeMarks || 0),
      csvEscape(q.subject?.subjectCode || ''),
      csvEscape(q.course?.courseCode || ''),
      csvEscape(q.chapterNumber ?? ''),
      csvEscape(q.chapterTitle || ''),
      csvEscape(q.topic || ''),
      csvEscape(q.learningOutcome || ''),
      csvEscape((q.tags || []).join(';')),
      csvEscape(q.status),
    ];
    csvLines.push(row.join(','));
  }

  return {
    format: 'csv',
    contentType: 'text/csv; charset=utf-8',
    filename: `diksha-questions-${new Date().toISOString().slice(0, 10)}.csv`,
    body: csvLines.join('\r\n'),
    count: hydrated.length,
  };
};

module.exports = {
  MAX_IMPORT_ROWS,
  QUESTION_TYPES,
  parseCsvRows,
  parseCsvQuestionFile,
  bulkImportQuestions,
  bulkImportFromUploadedFile,
  exportQuestions,
};
