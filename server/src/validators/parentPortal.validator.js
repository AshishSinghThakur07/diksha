// server/src/validators/parentPortal.validator.js
// Strict self-service input validation for authenticated PARENT portal requests (/api/parents/me).

const { z } = require('zod');
const { parse, objectIdSchema, fields, hasAnyValue } = require('./parent.validator');

const updateSelfParentProfileSchema = z
  .strictObject({
    phone: fields.phone().optional(),
    alternatePhone: fields.phone().optional(),
    email: fields.email().optional(),
    preferredLanguage: fields.preferredLanguage().optional(),
  })
  .refine(hasAnyValue, 'Provide at least one profile field to update.');

module.exports = {
  parse,
  objectIdSchema,
  updateSelfParentProfileSchema,
};
