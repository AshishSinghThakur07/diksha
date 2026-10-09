// server/src/models/Membership.js
// Institute membership — links User to Institute with a Role

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');

const ROLES = ['SUPER_ADMIN', 'INSTITUTE_ADMIN', 'BRANCH_ADMIN', 'TUTOR', 'STUDENT', 'PARENT'];

const membershipSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required'],
    },
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: [true, 'Institute ID is required'],
    },
    role: {
      type: String,
      enum: ROLES,
      required: [true, 'Role is required'],
    },
    branchIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Branch',
      },
    ],
    status: {
      type: String,
      enum: ['active', 'inactive', 'pending', 'suspended'],
      default: 'active',
    },
    invitedAt: {
      type: Date,
    },
    joinedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

// Compound unique: one membership per user per institute per role
membershipSchema.index({ userId: 1, instituteId: 1, role: 1 }, { unique: true });
membershipSchema.index({ userId: 1, instituteId: 1 });
membershipSchema.index({ instituteId: 1, role: 1 });

// Tenant-owned: every query must declare its institute (see utils/schema/tenantScope.js)
membershipSchema.plugin(tenantScope);

const Membership = mongoose.model('Membership', membershipSchema);

module.exports = Membership;
module.exports.ROLES = ROLES;
