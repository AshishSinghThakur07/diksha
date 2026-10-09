// server/src/utils/activeBranchCookie.js
// The "current branch" the user has selected in the UI.
//
// This cookie is a CONVENIENCE HINT, never a security boundary: the server re-validates the id
// against the caller's current grants on every read (see services/branchContext.service.js), so a
// stale, forged or revoked value is ignored. httpOnly so scripts cannot read or fix it up.

const COOKIE_NAME = 'diksha_branch';
const OBJECT_ID_SHAPE = /^[a-f\d]{24}$/i;

const baseOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
});

const setActiveBranchCookie = (res, branchId) => {
  res.cookie(COOKIE_NAME, String(branchId), { ...baseOptions(), maxAge: 30 * 24 * 60 * 60 * 1000 });
};

const clearActiveBranchCookie = (res) => {
  res.cookie(COOKIE_NAME, '', { ...baseOptions(), expires: new Date(0) });
};

/** The raw cookie value if it is shaped like an ObjectId, else null. Not yet trusted. */
const readActiveBranchHint = (req) => {
  const value = req.cookies && req.cookies[COOKIE_NAME];
  return typeof value === 'string' && OBJECT_ID_SHAPE.test(value) ? value : null;
};

module.exports = { COOKIE_NAME, setActiveBranchCookie, clearActiveBranchCookie, readActiveBranchHint };
