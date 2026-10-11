// server/src/middleware/noStore.js
// `Cache-Control: no-store` for responses that carry personal data (students). Mounted BEFORE body parsing in app.js so that even an answer
// produced by the body parser (malformed JSON, an oversized body) is covered — an error from a router middleware would not be.

const noStore = (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};

module.exports = noStore;
