// server/src/middleware/fileUpload.middleware.js
// Multer memory upload middleware enforcing ceiling size before service validation (Module 21).

const multer = require('multer');
const { MAX_MULTIPART_BYTES } = require('../storage/filePolicy');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_MULTIPART_BYTES,
    files: 1,
  },
}).single('file');

const fileUploadMiddleware = (req, res, next) => {
  upload(req, res, (err) => {
    if (err) return next(err);
    return next();
  });
};

module.exports = { fileUploadMiddleware };
