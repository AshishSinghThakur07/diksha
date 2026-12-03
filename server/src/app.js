// server/src/app.js
// Express application setup

require('./config/database');
const express = require('express');
const cors    = require('cors');
const cookieParser = require('cookie-parser');

const authRoutes      = require('./routes/auth.routes');
const accountRoutes   = require('./routes/account.routes');
const instituteRoutes = require('./routes/institute.routes');
const branchRoutes    = require('./routes/branch.routes');
const planRoutes      = require('./routes/plan.routes');
const subscriptionRoutes      = require('./routes/subscription.routes');
const subscriptionAdminRoutes = require('./routes/subscriptionAdmin.routes');
const dashboardRoutes = require('./routes/dashboard.routes');
const studentRoutes   = require('./routes/student.routes');
const courseRoutes    = require('./routes/course.routes');
const subjectRoutes   = require('./routes/subject.routes');
const academicSessionRoutes = require('./routes/academicSession.routes');
const parentRoutes    = require('./routes/parent.routes');
const parentPortalRoutes = require('./routes/parentPortal.routes');
const guardianRoutes  = require('./routes/guardian.routes');
const tutorRoutes     = require('./routes/tutor.routes');
const batchRoutes     = require('./routes/batch.routes');
const userRoutes      = require('./routes/user.routes');
const timetableRoutes = require('./routes/timetable.routes');
const attendanceRoutes = require('./routes/attendance.routes');
const attendanceAnalyticsRoutes = require('./routes/attendanceAnalytics.routes');
const announcementRoutes = require('./routes/announcement.routes');
const communityRoutes = require('./routes/community.routes');
const fileRoutes = require('./routes/file.routes');
const studyMaterialRoutes = require('./routes/studyMaterial.routes');
const assignmentRoutes = require('./routes/assignment.routes');
const submissionRoutes = require('./routes/submission.routes');
const notificationRoutes = require('./routes/notification.routes');
const questionRoutes = require('./routes/question.routes');
const questionBankRoutes = require('./routes/questionBank.routes');
const mcqEngineRoutes = require('./routes/mcqEngine.routes');
const questionEngineRoutes = require('./routes/questionEngine.routes');
const assessmentRoutes = require('./routes/assessment.routes');
const assessmentAttemptRoutes = require('./routes/assessmentAttempt.routes');
const evaluationRoutes = require('./routes/evaluation.routes');
const quizRoutes = require('./routes/quiz.routes');
const resultRoutes = require('./routes/result.routes');
const studentAnalyticsRoutes = require('./routes/studentAnalytics.routes');
const batchAnalyticsRoutes = require('./routes/batchAnalytics.routes');
const feeRoutes = require('./routes/fee.routes');
const paymentRoutes = require('./routes/payment.routes');
const billingRoutes = require('./routes/billing.routes');
const platformOperations = require('./routes/platformOperations.routes');
const customDomain = require('./middleware/customDomain.middleware');
const { recordUsage } = require('./services/platform/usage');
const noStore = require('./middleware/noStore');
const { notFound, errorHandler } = require('./middleware/error.middleware');
const AppError = require('./utils/AppError');
const releaseSecurity = require('./middleware/releaseSecurity.middleware');
const operationsStatus = require('./services/operationsStatus');
const { proxyAddresses, canonicalOrigin } = require('./config/runtime');
const { mountClient } = require('./config/clientHosting');

const app = express();

// Do not advertise the framework (X-Powered-By: Express)
app.disable('x-powered-by');
app.set('trust proxy', proxyAddresses(process.env.TRUST_PROXY));
app.use('/api', noStore, operationsStatus.track);
app.use(releaseSecurity);
app.get('/api/live', operationsStatus.live);
app.get('/api/ready', operationsStatus.ready);

// ─── CORS ─────────────────────────────────────────────────────────────────────
const allowedOrigins = [
  canonicalOrigin(process.env.CLIENT_URL) || process.env.CLIENT_URL,
  process.env.NODE_ENV !== 'production' ? 'http://localhost:5173' : null,
].filter(Boolean);

app.use('/api', customDomain);
app.use(cors((req, configure) => configure(null, {
  origin: (origin, callback) => {
    const workspace = req.customDomain;
    const allowed = workspace
      ? workspace.ready && origin === `https://${workspace.hostname}`
      : allowedOrigins.includes(origin);
    if (!origin || allowed) {
      callback(null, true);
    } else {
      // A refused origin is a 403 with the generic message — not an unhandled 500 that echoes the origin back
      callback(AppError.forbidden());
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  // X-Institute-Id: lets a SUPER_ADMIN name the institute to act on (ignored for every other role)
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Institute-Id'],
})));

// ─── NO-STORE FOR PERSONAL DATA ────────────────────────────────────────────────
// Before body parsing: an answer produced by the parser itself (malformed JSON, an oversized body) must carry the header too.
app.use('/api/students', noStore);
app.use('/api/parents',  noStore);
app.use('/api/tutors',   noStore);
app.use('/api/batches',  noStore);
app.use('/api/users',    noStore);
app.use('/api/timetables', noStore);
app.use('/api/attendance', noStore);
app.use('/api/attendance-analytics', noStore);
app.use('/api/announcements', noStore);
app.use('/api/communities', noStore);
app.use('/api/files', noStore);
app.use('/api/study-materials', noStore);
app.use('/api/assignments', noStore);
app.use('/api/submissions', noStore);
app.use('/api/notifications', noStore);
app.use('/api/questions', noStore);
app.use('/api/quizzes', noStore);
app.use('/api/results', noStore);
app.use('/api/student-analytics', noStore);
app.use('/api/batch-analytics', noStore);
app.use('/api/fees', noStore);
app.use('/api/payments', noStore);
app.use('/api/fee-checkouts', noStore);
app.use('/api/saas-billing', noStore);
app.use(['/api/platform', '/api/workspace', '/api/public/branding'], noStore);

// ─── BODY PARSING ──────────────────────────────────────────────────────────────
// Razorpay signs the original bytes, so its webhook runs before the global JSON parser.
app.use('/api/payment-webhooks/razorpay', billingRoutes.webhookRouter);
// Dedicated 1 MB ceiling for validated bulk question bank imports (max 200 items); all other JSON routes enforce 10 KB.
app.use('/api/questions/import', express.json({ limit: '1mb' }));
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));
app.use(cookieParser());

// ─── HEALTH CHECK ──────────────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'DIKSHA API is running.',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development',
    version: '1.0.0',
  });
});

// ─── API ROUTES ────────────────────────────────────────────────────────────────
app.use('/api/auth',       authRoutes);
app.get('/api/public/branding', platformOperations.publicBranding);
app.get('/api/public/support', (_req, res) => {
  const email = process.env.DIKSHA_SUPPORT_EMAIL || '';
  res.json({ success: true, data: { email: /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email) ? email : null } });
});
app.get('/api/public/branding-assets/:id', platformOperations.brandingAsset);
app.use('/api/platform', platformOperations.platform);
app.use('/api/workspace', platformOperations.workspace);
app.use('/api/account',    accountRoutes);
app.use('/api/institutes', instituteRoutes);
app.use('/api/branches',   branchRoutes);
app.use('/api/plans',      planRoutes);
app.use('/api/subscription',  subscriptionRoutes);
app.use('/api/subscriptions', subscriptionAdminRoutes);
app.use('/api/saas-billing', billingRoutes.saasRouter);
app.use('/api/fee-checkouts', billingRoutes.feeRouter);
app.use('/api/dashboard', dashboardRoutes);
// Mounted BEFORE studentRoutes: Express tries middleware in registration order
app.use('/api/students/:studentId/guardians', guardianRoutes);
app.use('/api/students',  studentRoutes);
// Mounted BEFORE parentRoutes so /api/parents/me does not match /:parentId
app.use('/api/parents/me', parentPortalRoutes);
app.use('/api/parents',   parentRoutes);
app.use('/api/tutors',    tutorRoutes);
app.use('/api/courses',   courseRoutes);
app.use('/api/subjects',  subjectRoutes);
app.use('/api/academic-sessions', academicSessionRoutes);
app.use('/api/batches',   batchRoutes);
app.use('/api/users',     userRoutes);
app.use('/api/timetables', recordUsage, timetableRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/attendance-analytics', attendanceAnalyticsRoutes);
app.use('/api/announcements', announcementRoutes);
app.use('/api/communities', communityRoutes);
app.use('/api/files', fileRoutes);
app.use('/api/study-materials', recordUsage, studyMaterialRoutes);
app.use('/api/assignments', assignmentRoutes);
app.use('/api/submissions', submissionRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/questions', questionRoutes);
app.use('/api/question-banks', questionBankRoutes);
app.use('/api/mcq-engine', mcqEngineRoutes);
app.use('/api/question-engine', questionEngineRoutes);
app.use('/api/assessments', recordUsage, assessmentRoutes);
app.use('/api/assessment-attempts', assessmentAttemptRoutes);
app.use('/api/evaluations', evaluationRoutes);
app.use('/api/quizzes', quizRoutes);
app.use('/api/results', resultRoutes);
app.use('/api/student-analytics', studentAnalyticsRoutes);
app.use('/api/batch-analytics', batchAnalyticsRoutes);
app.use('/api/fees', recordUsage, feeRoutes);
app.use('/api/payments', paymentRoutes);

if (process.env.DIKSHA_SERVE_CLIENT === 'true') mountClient(app);

// ─── ERROR HANDLING ────────────────────────────────────────────────────────────
app.use(notFound);
app.use(errorHandler);

module.exports = app;
