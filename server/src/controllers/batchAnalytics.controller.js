// server/src/controllers/batchAnalytics.controller.js
// Express REST Controller for Batch Analytics & Academic Performance Dashboard (/api/batch-analytics, Module 35).

const {
  parse,
  batchIdParamSchema,
  batchListQuerySchema,
  batchAnalyticsQuerySchema,
  batchExportQuerySchema,
} = require('../validators/batchAnalytics.validator');
const accessSvc = require('../services/analytics/batchAnalyticsAccess.service');
const overviewSvc = require('../services/analytics/batchOverviewAnalytics.service');
const dashboardSvc = require('../services/analytics/batchDashboardAnalytics.service');
const exportSvc = require('../services/analytics/batchExport.service');

const getBatches = async (req, res, next) => {
  try {
    const query = parse(batchListQuerySchema, req.query || {});
    const data = await accessSvc.listScopedBatchesForAnalytics({ access: req.access, query });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getPlatformSummary = async (req, res, next) => {
  try {
    const data = await overviewSvc.getPlatformBatchAnalyticsSummary({ access: req.access });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getBatchDashboard = async (req, res, next) => {
  try {
    const { batchId } = parse(batchIdParamSchema, req.params);
    const query = parse(batchAnalyticsQuerySchema, req.query || {});
    const data = await dashboardSvc.getBatchDashboardAnalytics({
      access: req.access,
      batchId,
      rawQuery: query,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getBatchOverview = async (req, res, next) => {
  try {
    const { batchId } = parse(batchIdParamSchema, req.params);
    const query = parse(batchAnalyticsQuerySchema, req.query || {});
    const data = await dashboardSvc.getBatchOverviewSection({
      access: req.access,
      batchId,
      rawQuery: query,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getBatchAcademic = async (req, res, next) => {
  try {
    const { batchId } = parse(batchIdParamSchema, req.params);
    const query = parse(batchAnalyticsQuerySchema, req.query || {});
    const data = await dashboardSvc.getBatchAcademicSection({
      access: req.access,
      batchId,
      rawQuery: query,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getBatchAttendance = async (req, res, next) => {
  try {
    const { batchId } = parse(batchIdParamSchema, req.params);
    const query = parse(batchAnalyticsQuerySchema, req.query || {});
    const data = await dashboardSvc.getBatchAttendanceSection({
      access: req.access,
      batchId,
      rawQuery: query,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getBatchStudentComparison = async (req, res, next) => {
  try {
    const { batchId } = parse(batchIdParamSchema, req.params);
    const query = parse(batchAnalyticsQuerySchema, req.query || {});
    const data = await dashboardSvc.getBatchComparisonSection({
      access: req.access,
      batchId,
      rawQuery: query,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const exportBatchReport = async (req, res, next) => {
  try {
    const { batchId } = parse(batchIdParamSchema, req.params);
    const query = parse(batchExportQuerySchema, req.query || {});
    const exported = await exportSvc.exportBatchAnalytics({
      access: req.access,
      batchId,
      rawQuery: query,
    });
    res.setHeader('Content-Type', exported.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
    res.status(200).send(exported.body);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getBatches,
  getPlatformSummary,
  getBatchDashboard,
  getBatchOverview,
  getBatchAcademic,
  getBatchAttendance,
  getBatchStudentComparison,
  exportBatchReport,
};
