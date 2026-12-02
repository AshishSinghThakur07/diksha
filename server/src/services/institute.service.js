// server/src/services/institute.service.js
// Business logic for Institute operations
// Route → Controller → Service → Model → MongoDB

const Institute = require('../models/Institute');
const { STATUS } = require('../utils/schema/baseSchema');
const { setInstituteAuditContext } = require('./platform/audit');

/**
 * Create a new institute
 * @param {Object} data - Institute fields
 * @returns {Promise<Institute>}
 */
const createInstitute = async (data) => {
  const institute = new Institute(data);
  return institute.save();
};

/**
 * Find institute by ID
 * @param {string} id
 * @returns {Promise<Institute|null>}
 */
const findInstituteById = async (id) => {
  return Institute.findById(id);
};

/**
 * Find institute by slug
 * @param {string} slug
 * @returns {Promise<Institute|null>}
 */
const findInstituteBySlug = async (slug) => {
  return Institute.findOne({ slug: slug.toLowerCase() });
};

/**
 * List all institutes (admin/platform use)
 * @param {Object} filters - { status, subscriptionPlan }
 * @param {Object} pagination - { page, limit }
 * @returns {Promise<{ institutes, total, page, pages }>}
 */
const listInstitutes = async (filters = {}, pagination = {}) => {
  const { status, subscriptionPlan } = filters;
  const page  = Math.max(1, parseInt(pagination.page) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(pagination.limit) || 20));
  const skip  = (page - 1) * limit;

  const query = {};
  if (typeof status === 'string' && Object.values(STATUS).includes(status)) query.status = status;
  if (typeof subscriptionPlan === 'string' && subscriptionPlan.trim()) query.subscriptionPlan = subscriptionPlan.trim();

  const [institutes, total] = await Promise.all([
    Institute.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Institute.countDocuments(query),
  ]);

  return { institutes, total, page, pages: Math.ceil(total / limit) };
};

/**
 * Update institute by ID
 * @param {string} id
 * @param {Object} data - Fields to update
 * @returns {Promise<Institute|null>}
 */
const updateInstitute = async (id, data) => {
  const update = () => Institute.findByIdAndUpdate(
    id,
    { $set: data },
    { new: true, runValidators: true }
  );
  if (data.status === undefined) return update();
  return Institute.db.transactionForCollection('institutes', async (client) => {
    await setInstituteAuditContext(client, data.updatedBy, 'Institute profile status updated');
    return update();
  });
};

/**
 * Soft-delete: set status to archived
 * @param {string} id
 * @returns {Promise<Institute|null>}
 */
const archiveInstitute = async (id, actor) => {
  return Institute.db.transactionForCollection('institutes', async (client) => {
    await setInstituteAuditContext(client, actor, 'Institute archived');
    return Institute.findByIdAndUpdate(
    id,
    { $set: { status: STATUS.ARCHIVED } },
    { new: true }
    );
  });
};

module.exports = {
  createInstitute,
  findInstituteById,
  findInstituteBySlug,
  listInstitutes,
  updateInstitute,
  archiveInstitute,
};
