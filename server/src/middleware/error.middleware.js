// server/src/middleware/error.middleware.js
// Global error handling middleware — handles application and database errors cleanly

const { event } = require('../utils/operationalLog');

/**
 * Handle 404 — route not found
 */
const notFound = (req, res, next) => {
  // the PATH only: a query string may carry personal data (a student search) and must not be echoed back or written to a log
  const error = new Error(`Route not found: ${req.method} ${req.path}`);
  error.statusCode = 404;
  next(error);
};

/**
 * Global error handler
 * Handles Mongoose validation, duplicate key, CastError, JWT errors, and app errors.
 * Never exposes stack traces or sensitive DB details to clients in production.
 */
// Express identifies error handlers by their 4-argument signature, so `next` must stay.
const errorHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);
  let statusCode = err.statusCode || err.status || 500;
  let message    = err.message || 'Internal Server Error';
  let errors     = null; // field-level validation errors
  let code       = null; // stable machine-readable error code (AppError only)
  let details    = null; // non-sensitive facts for the UI (AppError only)

  // ── Operational errors raised by services (AppError) ──────────────────────
  if (err.isOperational) {
    errors  = err.fieldErrors;
    code    = err.errorCode;
    details = err.details;
  }

  // ── Malformed JSON body ───────────────────────────────────────────────────
  else if (err.type === 'entity.parse.failed') {
    statusCode = 400;
    message = 'Malformed JSON in request body.';
  }

  // PostgreSQL text columns and JSONB cannot represent a zero byte.
  else if (err.code === '22021' || err.code === '22P05') {
    statusCode = 400;
    message = 'Text contains an unsupported character.';
  }

  // ── Mongoose ValidationError ──────────────────────────────────────────────
  else if (err.name === 'ValidationError') {
    statusCode = 400;
    errors = {};
    Object.values(err.errors).forEach((e) => {
      errors[e.path] = e.message;
    });
    message = 'Validation failed. Please check the highlighted fields.';
  }

  // ── MongoDB Duplicate Key (11000) ─────────────────────────────────────────
  else if (err.code === 11000) {
    statusCode = 409;
    const field = Object.keys(err.keyValue || {})[0] || 'field';
    const value = err.keyValue?.[field] || '';
    // Humanize field name
    const humanField = field
      .replace(/([A-Z])/g, ' $1')
      .replace(/^./, (s) => s.toUpperCase())
      .trim();
    message = `${humanField} "${value}" already exists.`;
  }

  // ── Mongoose CastError (invalid ObjectId) ────────────────────────────────
  else if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid ${err.path}: "${err.value}" is not a valid ID.`;
  }

  // ── JWT Errors ────────────────────────────────────────────────────────────
  else if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    message = 'Invalid token. Please log in again.';
  }
  else if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Your session has expired. Please log in again.';
  }
  // A validly signed token whose `nbf` is still in the future — jsonwebtoken throws NotBeforeError, which is
  // NOT a JsonWebTokenError by name, so it used to fall through to a 500.
  else if (err.name === 'NotBeforeError') {
    statusCode = 401;
    message = 'Invalid token. Please log in again.';
  }

  // ── Multer Upload Errors ──────────────────────────────────────────────────
  else if (err.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') {
      statusCode = 413;
      code = 'FILE_TOO_LARGE';
      message = 'Attachment exceeds the maximum allowed size of 5 MB.';
    } else {
      statusCode = 400;
      code = 'UPLOAD_VALIDATION_ERROR';
      message = err.message || 'Invalid attachment upload request.';
    }
  }

  // ── MongoDB Connection / Network Errors ───────────────────────────────────
  else if (
    err.name === 'MongoNetworkError' ||
    err.name === 'MongoServerError' ||
    err.name === 'MongoServerSelectionError' ||
    /^(08|53|57P)/.test(String(err.code)) ||
    ['55P03', '57014', '40001', '40P01', 'ECONNREFUSED', 'ETIMEDOUT'].includes(err.code)
  ) {
    statusCode = 503;
    code = 'DATABASE_UNAVAILABLE';
    message = 'Database is temporarily unavailable. Please try again shortly.';
  }

  // ── Never leak internals of unexpected failures outside development ───────
  const isUnexpected = statusCode === 500 && !err.isOperational;
  if (isUnexpected && process.env.NODE_ENV !== 'development') {
    message = 'Something went wrong. Please try again.';
  }

  // ── Logging ───────────────────────────────────────────────────────────────
  if (process.env.NODE_ENV === 'test') {
    // keep test output readable
  } else if (process.env.NODE_ENV === 'development') {
    console.error('[ERROR]', {
      name:    err.name,
      code:    err.code,
      message: err.message,
      stack:   err.stack,
    });
  } else {
    if (statusCode >= 500) event('error', 'http.request_failed', { requestId: req.requestId, status: statusCode });
  }

  // ── Response ──────────────────────────────────────────────────────────────
  const response = {
    success: false,
    message,
    ...(code && { code }),
    ...(errors && { errors }),
    ...(details && { details }),
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  };

  res.status(statusCode).json(response);
};

module.exports = { notFound, errorHandler };
