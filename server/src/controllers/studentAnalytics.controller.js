// server/src/controllers/studentAnalytics.controller.js
// Express REST Controller for Student Performance Analytics (/api/student-analytics, Module 34).

const {
  parse,
  studentIdParamSchema,
  studentAnalyticsQuerySchema,
  staffStudentListQuerySchema,
} = require('../validators/studentAnalytics.validator');
const dashboardSvc = require('../services/analytics/studentDashboardAnalytics.service');
const accessSvc = require('../services/analytics/studentAnalyticsAccess.service');

const getMyDashboard = async (req, res, next) => {
  try {
    const filters = parse(studentAnalyticsQuerySchema, req.query || {});
    const data = await dashboardSvc.getStudentDashboardAnalytics({
      access: req.access,
      mode: 'self',
      filters,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getChildDashboard = async (req, res, next) => {
  try {
    const { studentId } = parse(studentIdParamSchema, req.params);
    const filters = parse(studentAnalyticsQuerySchema, req.query || {});
    const data = await dashboardSvc.getStudentDashboardAnalytics({
      access: req.access,
      mode: 'child',
      requestedStudentId: studentId,
      filters,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getStaffStudentList = async (req, res, next) => {
  try {
    const query = parse(staffStudentListQuerySchema, req.query || {});
    const data = await accessSvc.listScopedStudentsForAnalytics({ access: req.access, query });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getStaffStudentDashboard = async (req, res, next) => {
  try {
    const { studentId } = parse(studentIdParamSchema, req.params);
    const filters = parse(studentAnalyticsQuerySchema, req.query || {});
    const data = await dashboardSvc.getStudentDashboardAnalytics({
      access: req.access,
      mode: 'staff',
      requestedStudentId: studentId,
      filters,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getMyDashboard,
  getChildDashboard,
  getStaffStudentList,
  getStaffStudentDashboard,
};
