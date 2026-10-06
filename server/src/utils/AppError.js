// server/src/utils/AppError.js
// Operational (expected) error with an HTTP status, a stable machine-readable code and optional
// per-field messages. The global error middleware turns it into a safe JSON response.

class AppError extends Error {
  /**
   * @param {number} statusCode
   * @param {string} message          safe to show to the end user
   * @param {{ code?: string, errors?: Record<string,string> }} [extra]
   */
  constructor(statusCode, message, { code, errors } = {}) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.errorCode = code || null;
    this.fieldErrors = errors || null;
    this.isOperational = true;
  }
}

AppError.badRequest = (message, extra) => new AppError(400, message, extra);
AppError.forbidden  = (message = 'You do not have permission to perform this action.', extra) =>
  new AppError(403, message, { code: 'FORBIDDEN', ...extra });
AppError.notFound   = (message = 'Not found.', extra) => new AppError(404, message, { code: 'NOT_FOUND', ...extra });
AppError.conflict   = (message, extra) => new AppError(409, message, { code: 'CONFLICT', ...extra });

module.exports = AppError;
