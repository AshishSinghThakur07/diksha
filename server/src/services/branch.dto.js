// server/src/services/branch.dto.js
// The only shape in which branches leave the server.
// Explicit allow-list: internal/audit fields (createdBy, updatedBy, __v) are never serialized,
// for any role. `permissions` tells the UI which actions to offer — a convenience, not a boundary.

const { permissionsOn } = require('../authorization/accessContext');

const toBranchDTO = (branch, access) => ({
  id: String(branch._id),
  name: branch.name,
  code: branch.code,
  slug: branch.slug,
  description: branch.description || '',
  status: branch.status,
  isHeadOffice: !!branch.isHeadOffice,
  phone: branch.phone || '',
  email: branch.email || '',
  contactPerson: {
    name: (branch.contactPerson && branch.contactPerson.name) || '',
    phone: (branch.contactPerson && branch.contactPerson.phone) || '',
  },
  address: {
    line1: (branch.address && branch.address.line1) || '',
    line2: (branch.address && branch.address.line2) || '',
    city: (branch.address && branch.address.city) || '',
    state: (branch.address && branch.address.state) || '',
    pincode: (branch.address && branch.address.pincode) || '',
    country: (branch.address && branch.address.country) || '',
  },
  createdAt: branch.createdAt,
  updatedAt: branch.updatedAt,
  permissions: permissionsOn(access, branch),
});

module.exports = { toBranchDTO };
