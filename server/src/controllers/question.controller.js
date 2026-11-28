// server/src/controllers/question.controller.js
// HTTP request handlers for DIKSHA Question Bank (/api/questions, Module 26).

const questionService = require('../services/question.service');
const importExportService = require('../services/questionImportExport.service');
const {
  parse,
  questionIdParamSchema,
  versionParamSchema,
  createQuestionSchema,
  updateQuestionSchema,
  checkDuplicateSchema,
  listQuestionsQuerySchema,
  previewQuestionQuerySchema,
  restoreVersionSchema,
  summaryQuerySchema,
  bulkImportSchema,
  exportQuestionsQuerySchema,
} = require('../validators/questionBank.validator');

const getMetadata = async (req, res, next) => {
  try {
    const data = await questionService.getMetadata({ access: req.access });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getSummary = async (req, res, next) => {
  try {
    const query = parse(summaryQuerySchema, req.query);
    const data = await questionService.getSummary({ access: req.access, query });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const checkDuplicate = async (req, res, next) => {
  try {
    const payload = parse(checkDuplicateSchema, req.body);
    const data = await questionService.checkDuplicate({ access: req.access, payload });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const createQuestion = async (req, res, next) => {
  try {
    const payload = parse(createQuestionSchema, req.body);
    const result = await questionService.createQuestion({ access: req.access, payload });
    res.status(result.deduplicated ? 200 : 201).json({
      success: true,
      message: result.deduplicated
        ? 'Existing question returned for duplicate request.'
        : 'Question created successfully.',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const listQuestions = async (req, res, next) => {
  try {
    const query = parse(listQuestionsQuerySchema, req.query);
    const data = await questionService.listQuestions({ access: req.access, query });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getQuestionById = async (req, res, next) => {
  try {
    const { id } = parse(questionIdParamSchema, req.params);
    const question = await questionService.getQuestionById({
      access: req.access,
      questionId: id,
      includeAnswerKey: true,
    });
    res.status(200).json({ success: true, data: { question } });
  } catch (error) {
    next(error);
  }
};

const updateQuestion = async (req, res, next) => {
  try {
    const { id } = parse(questionIdParamSchema, req.params);
    const payload = parse(updateQuestionSchema, req.body);
    const question = await questionService.updateQuestion({
      access: req.access,
      questionId: id,
      payload,
    });
    res.status(200).json({
      success: true,
      message: 'Question updated (new version saved).',
      data: { question },
    });
  } catch (error) {
    next(error);
  }
};

const archiveQuestion = async (req, res, next) => {
  try {
    const { id } = parse(questionIdParamSchema, req.params);
    const question = await questionService.archiveQuestion({
      access: req.access,
      questionId: id,
    });
    res.status(200).json({
      success: true,
      message: 'Question archived.',
      data: { question },
    });
  } catch (error) {
    next(error);
  }
};

const restoreQuestion = async (req, res, next) => {
  try {
    const { id } = parse(questionIdParamSchema, req.params);
    const question = await questionService.restoreQuestion({
      access: req.access,
      questionId: id,
    });
    res.status(200).json({
      success: true,
      message: 'Question restored to draft.',
      data: { question },
    });
  } catch (error) {
    next(error);
  }
};

const previewQuestion = async (req, res, next) => {
  try {
    const { id } = parse(questionIdParamSchema, req.params);
    const query = parse(previewQuestionQuerySchema, req.query);
    const data = await questionService.previewQuestion({
      access: req.access,
      questionId: id,
      includeAnswerKey: Boolean(query.includeAnswerKey),
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const listQuestionVersions = async (req, res, next) => {
  try {
    const { id } = parse(questionIdParamSchema, req.params);
    const data = await questionService.listQuestionVersions({
      access: req.access,
      questionId: id,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getQuestionVersion = async (req, res, next) => {
  try {
    const { id, version } = parse(versionParamSchema, req.params);
    const query = parse(previewQuestionQuerySchema, req.query);
    const versionRecord = await questionService.getQuestionVersion({
      access: req.access,
      questionId: id,
      version,
      includeAnswerKey: query.includeAnswerKey !== false,
    });
    res.status(200).json({ success: true, data: { versionRecord } });
  } catch (error) {
    next(error);
  }
};

const restoreQuestionVersion = async (req, res, next) => {
  try {
    const { id, version } = parse(versionParamSchema, req.params);
    const { changeNote } = parse(restoreVersionSchema, req.body || {});
    const question = await questionService.restoreQuestionVersion({
      access: req.access,
      questionId: id,
      version,
      changeNote,
    });
    res.status(200).json({
      success: true,
      message: `Question restored to content from version ${version} as a new version.`,
      data: { question },
    });
  } catch (error) {
    next(error);
  }
};

const bulkImportQuestions = async (req, res, next) => {
  try {
    const payload = parse(bulkImportSchema, req.body);
    const data = await importExportService.bulkImportQuestions({
      access: req.access,
      ...payload,
    });
    res.status(payload.dryRun ? 200 : 201).json({
      success: true,
      message: payload.dryRun
        ? 'Bulk import dry-run completed.'
        : `Imported ${data.importedCount} question(s).`,
      data,
    });
  } catch (error) {
    next(error);
  }
};

const bulkImportFile = async (req, res, next) => {
  try {
    const options = {
      duplicateMode: req.body?.duplicateMode,
      questionBankId: req.body?.questionBankId || null,
      defaultStatus: req.body?.defaultStatus,
      dryRun: req.body?.dryRun,
    };
    const data = await importExportService.bulkImportFromUploadedFile({
      access: req.access,
      file: req.file,
      options,
    });
    res.status(data.dryRun ? 200 : 201).json({
      success: true,
      message: data.dryRun
        ? 'Bulk file import dry-run completed.'
        : `Imported ${data.importedCount} question(s) from file.`,
      data,
    });
  } catch (error) {
    next(error);
  }
};

const exportQuestions = async (req, res, next) => {
  try {
    const query = parse(exportQuestionsQuerySchema, req.query);
    const result = await importExportService.exportQuestions({
      access: req.access,
      query,
    });
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.status(200).send(result.body);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getMetadata,
  getSummary,
  checkDuplicate,
  bulkImportQuestions,
  bulkImportFile,
  exportQuestions,
  createQuestion,
  listQuestions,
  getQuestionById,
  previewQuestion,
  listQuestionVersions,
  getQuestionVersion,
  restoreQuestionVersion,
  updateQuestion,
  archiveQuestion,
  restoreQuestion,
};
