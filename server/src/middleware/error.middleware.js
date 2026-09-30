// server/src/middleware/error.middleware.js
// Global error handling middleware — handles Mongoose + application errors cleanly

/**
 * Handle 404 — route not found
 */
const notFound = (req, res, next) => {
  const error = new Error(`Route not found: ${req.method} ${req.originalUrl}`);
  error.statusCode = 404;
  next(error);
};

/**
 * Global error handler
 * Handles Mongoose validation, duplicate key, CastError, JWT errors, and app errors.
 * Never exposes stack traces or sensitive DB details to clients in production.
 */
const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || err.status || 500;
  let message    = err.message || 'Internal Server Error';
  let errors     = null; // field-level validation errors

  // ── Mongoose ValidationError ──────────────────────────────────────────────
  if (err.name === 'ValidationError') {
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

  // ── MongoDB Connection / Network Errors ───────────────────────────────────
  else if (err.name === 'MongoNetworkError' || err.name === 'MongoServerError') {
    statusCode = 503;
    message = 'Database is temporarily unavailable. Please try again shortly.';
  }

  // ── Logging ───────────────────────────────────────────────────────────────
  if (process.env.NODE_ENV === 'development') {
    console.error('[ERROR]', {
      name:    err.name,
      code:    err.code,
      message: err.message,
      stack:   err.stack,
    });
  } else {
    // Production: minimal logging, no stack traces
    if (statusCode === 500) {
      console.error('[ERROR] Internal:', err.message);
    }
  }

  // ── Response ──────────────────────────────────────────────────────────────
  const response = {
    success: false,
    message,
    ...(errors && { errors }),
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  };

  res.status(statusCode).json(response);
};

module.exports = { notFound, errorHandler };
