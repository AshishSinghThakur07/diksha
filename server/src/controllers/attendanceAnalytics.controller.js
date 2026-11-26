// server/src/controllers/attendanceAnalytics.controller.js
// Thin HTTP controllers for /api/attendance-analytics (Module 18).

const analyticsService = require('../services/attendanceAnalytics.service');

const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

const getOverview = handle(async (req, res) => {
  const data = await analyticsService.getOverview(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const getDaily = handle(async (req, res) => {
  const data = await analyticsService.getDailyAnalytics(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const getWeekly = handle(async (req, res) => {
  const data = await analyticsService.getWeeklyAnalytics(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const getMonthly = handle(async (req, res) => {
  const data = await analyticsService.getMonthlyAnalytics(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const getBatches = handle(async (req, res) => {
  const data = await analyticsService.getBatchComparison(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const getStudentById = handle(async (req, res) => {
  const data = await analyticsService.getStudentAnalyticsById(req.access, req.params.studentId, req.query);
  res.status(200).json({ success: true, data });
});

const getMyStudent = handle(async (req, res) => {
  const data = await analyticsService.getMyStudentAnalytics(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const getMyParentChildren = handle(async (req, res) => {
  const data = await analyticsService.getMyParentChildrenAnalytics(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const getMyTeacher = handle(async (req, res) => {
  const data = await analyticsService.getTeacherAnalytics(req.access, 'me', req.query);
  res.status(200).json({ success: true, data });
});

const getTeacherById = handle(async (req, res) => {
  const data = await analyticsService.getTeacherAnalytics(req.access, req.params.teacherId, req.query);
  res.status(200).json({ success: true, data });
});

const getSubjects = handle(async (req, res) => {
  const data = await analyticsService.getSubjectAnalytics(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const getLowAttendance = handle(async (req, res) => {
  const data = await analyticsService.getLowAttendance(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const getTrends = handle(async (req, res) => {
  const data = await analyticsService.getTrends(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const getInsights = handle(async (req, res) => {
  const data = await analyticsService.getInsights(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const getReports = handle(async (req, res) => {
  const data = await analyticsService.getAnalyticsReports(req.access, req.query);
  res.status(200).json({ success: true, data });
});

module.exports = {
  getOverview,
  getDaily,
  getWeekly,
  getMonthly,
  getBatches,
  getStudentById,
  getMyStudent,
  getMyParentChildren,
  getMyTeacher,
  getTeacherById,
  getSubjects,
  getLowAttendance,
  getTrends,
  getInsights,
  getReports,
};
