// server/src/services/user.service.js
// Business logic for User operations
// Always scope queries with instituteId for multi-tenant isolation

const User = require('../models/User');
const { STATUS, ROLES } = require('../utils/schema/baseSchema');

/**
 * Create a user within an institute
 * @param {Object} data - Must include instituteId and role
 * @returns {Promise<User>}
 */
const createUser = async (data) => {
  const user = new User(data);
  return user.save();
};

/**
 * Find user by ID — MUST verify tenant ownership after calling this
 * @param {string} id
 * @returns {Promise<User|null>}
 */
const findUserById = async (id) => {
  return User.findById(id);
};

/**
 * Find user by phone within an institute (tenant-scoped)
 * @param {string} instituteId
 * @param {string} phone
 * @returns {Promise<User|null>}
 */
const findUserByPhone = async (instituteId, phone) => {
  return User.findOne({ instituteId, phone }).select('+password');
};

/**
 * Find user by email within an institute (tenant-scoped)
 * @param {string} instituteId
 * @param {string} email
 * @returns {Promise<User|null>}
 */
const findUserByEmail = async (instituteId, email) => {
  return User.findOne({ instituteId, email: email.toLowerCase() }).select('+password');
};

/**
 * List users in an institute — always tenant-scoped
 * @param {string} instituteId
 * @param {Object} filters - { role, status, search }
 * @param {Object} pagination - { page, limit }
 */
const listUsers = async (instituteId, filters = {}, pagination = {}) => {
  const { role, status, search } = filters;
  const page  = Math.max(1, parseInt(pagination.page) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(pagination.limit) || 20));
  const skip  = (page - 1) * limit;

  // Base query — always scoped to institute
  const query = { instituteId };
  if (role)   query.role   = role;
  if (status) query.status = status;
  if (search) {
    query.$or = [
      { fullName: { $regex: search, $options: 'i' } },
      { phone:    { $regex: search, $options: 'i' } },
      { email:    { $regex: search, $options: 'i' } },
    ];
  }

  const [users, total] = await Promise.all([
    User.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(query),
  ]);

  return { users, total, page, pages: Math.ceil(total / limit) };
};

/**
 * Update a user — always verify tenant ownership before calling
 * @param {string} id
 * @param {Object} data
 * @returns {Promise<User|null>}
 */
const updateUser = async (id, data) => {
  return User.findByIdAndUpdate(
    id,
    { $set: data },
    { new: true, runValidators: true }
  );
};

module.exports = {
  createUser,
  findUserById,
  findUserByPhone,
  findUserByEmail,
  listUsers,
  updateUser,
};
