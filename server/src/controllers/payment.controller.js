// server/src/controllers/payment.controller.js
// Express REST Controller for Institute Payment Records (/api/payments, Module 37).

const {
  parse,
  idParamSchema,
  studentIdParamSchema,
  recordPaymentSchema,
  listPaymentsQuerySchema,
} = require('../validators/payment.validator');
const paymentSvc = require('../services/payments/payment.service');

const recordPayment = async (req, res, next) => {
  try {
    const rawBody = parse(recordPaymentSchema, req.body || {});
    const data = await paymentSvc.recordPayment({ access: req.access, rawBody });
    res.status(data.idempotentReplay ? 200 : 201).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const listPayments = async (req, res, next) => {
  try {
    const query = parse(listPaymentsQuerySchema, req.query || {});
    const data = await paymentSvc.listPayments({ access: req.access, query });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getPaymentById = async (req, res, next) => {
  try {
    const { id } = parse(idParamSchema, req.params);
    const data = await paymentSvc.getPaymentById({ access: req.access, paymentId: id });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getStudentPaymentHistory = async (req, res, next) => {
  try {
    const { studentId } = parse(studentIdParamSchema, req.params);
    const data = await paymentSvc.getStudentPaymentHistoryForStaff({ access: req.access, studentId });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  recordPayment,
  listPayments,
  getPaymentById,
  getStudentPaymentHistory,
};
