// server/src/utils/validation.js
// Tiny request-input guards. Request bodies are untrusted JSON: a field expected to be a string can
// arrive as an object/array/number, which would otherwise surface as a 500 (TypeError) instead of a 400.

const isString = (value) => typeof value === 'string';

const isNonEmptyString = (value) => typeof value === 'string' && value.trim().length > 0;

module.exports = { isString, isNonEmptyString };
