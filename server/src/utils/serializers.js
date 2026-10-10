// server/src/utils/serializers.js
// The single place that decides what a user / institute looks like on the wire.
// `preferredLanguage` and `avatarUrl` live under `user.profile`; clients receive them flattened.
// `role` and `instituteId` are always included — the client needs them to pick navigation.
// Never serialize `password`, `passwordResetToken` or `passwordResetExpires`.

const serializeUser = (user) => ({
  id: user._id,
  fullName: user.fullName,
  email: user.email,
  phone: user.phone,
  role: user.role,
  instituteId: user.instituteId,
  preferredLanguage: user.profile?.preferredLanguage ?? 'en',
  avatarUrl: user.profile?.avatarUrl ?? '',
  isEmailVerified: user.isEmailVerified,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});

const serializeInstitute = (institute) => ({
  id: institute._id,
  name: institute.name,
  slug: institute.slug,
  status: institute.status,
  subscriptionPlan: institute.subscriptionPlan,
});

module.exports = { serializeUser, serializeInstitute };
