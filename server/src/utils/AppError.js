// server/src/utils/AppError.js
// Expected, user-facing failure (validation, conflict…) raised by a service and turned into an HTTP
// response by the controller. Anything that is NOT an AppError is treated as an unexpected error and
// goes to the global error handler.

class AppError extends Error {
  /**
   * @param {string} message - safe to show to the client
   * @param {number} [statusCode=400]
   * @param {Object<string,string>|null} [errors] - field-level messages, keyed by request field name
   */
  constructor(message, statusCode = 400, errors = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.errors = errors;
  }
}

module.exports = AppError;
