const { resolveRequestDomain } = require('../services/platform/domains');

async function customDomain(req, _res, next) {
  try {
    req.customDomain = await resolveRequestDomain(req);
    next();
  } catch (error) {
    next(error);
  }
}

module.exports = customDomain;
