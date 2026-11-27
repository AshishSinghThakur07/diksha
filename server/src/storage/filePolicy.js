// server/src/storage/filePolicy.js
// Centralized MIME, extension, magic-byte signature, size limits, and filename sanitization policy (Module 21).

const crypto = require('crypto');
const path = require('path');
const AppError = require('../utils/AppError');

const MB = 1024 * 1024;
const MAX_MULTIPART_BYTES = 10 * MB;

const DANGEROUS_EXTENSIONS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.sh',
  '.bash',
  '.zsh',
  '.ps1',
  '.vbs',
  '.js',
  '.mjs',
  '.cjs',
  '.ts',
  '.tsx',
  '.jsx',
  '.html',
  '.htm',
  '.xhtml',
  '.svg',
  '.php',
  '.py',
  '.rb',
  '.pl',
  '.jar',
  '.msi',
  '.dll',
  '.so',
  '.scr',
  '.pif',
  '.com',
  '.hta',
]);

const DANGEROUS_MIME_TYPES = new Set([
  'application/x-msdownload',
  'application/x-dosexec',
  'application/x-executable',
  'application/javascript',
  'text/javascript',
  'text/html',
  'application/xhtml+xml',
  'image/svg+xml',
  'application/x-httpd-php',
  'application/x-sh',
  'application/x-csh',
  'application/x-bat',
]);

const MIME_CATALOG = Object.freeze({
  'application/pdf': {
    extensions: ['.pdf'],
    label: 'PDF Document',
    magicType: 'pdf',
    previewable: true,
    resourceType: 'raw',
  },
  'image/png': {
    extensions: ['.png'],
    label: 'PNG Image',
    magicType: 'png',
    previewable: true,
    resourceType: 'image',
  },
  'image/jpeg': {
    extensions: ['.jpg', '.jpeg'],
    label: 'JPEG Image',
    magicType: 'jpeg',
    previewable: true,
    resourceType: 'image',
  },
  'image/webp': {
    extensions: ['.webp'],
    label: 'WebP Image',
    magicType: 'webp',
    previewable: true,
    resourceType: 'image',
  },
  'text/plain': {
    extensions: ['.txt'],
    label: 'Plain Text',
    magicType: 'text',
    previewable: false,
    resourceType: 'raw',
  },
  'text/csv': {
    extensions: ['.csv'],
    label: 'CSV Spreadsheet',
    magicType: 'text',
    previewable: false,
    resourceType: 'raw',
  },
  'application/msword': {
    extensions: ['.doc'],
    label: 'Word Document (DOC)',
    magicType: 'ole',
    previewable: false,
    resourceType: 'raw',
  },
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': {
    extensions: ['.docx'],
    label: 'Word Document (DOCX)',
    magicType: 'zip',
    previewable: false,
    resourceType: 'raw',
  },
  'application/vnd.ms-excel': {
    extensions: ['.xls'],
    label: 'Excel Spreadsheet (XLS)',
    magicType: 'ole',
    previewable: false,
    resourceType: 'raw',
  },
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': {
    extensions: ['.xlsx'],
    label: 'Excel Spreadsheet (XLSX)',
    magicType: 'zip',
    previewable: false,
    resourceType: 'raw',
  },
  'application/vnd.ms-powerpoint': {
    extensions: ['.ppt'],
    label: 'PowerPoint Presentation (PPT)',
    magicType: 'ole',
    previewable: false,
    resourceType: 'raw',
  },
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': {
    extensions: ['.pptx'],
    label: 'PowerPoint Presentation (PPTX)',
    magicType: 'zip',
    previewable: false,
    resourceType: 'raw',
  },
  'application/zip': {
    extensions: ['.zip'],
    label: 'ZIP Archive',
    magicType: 'zip',
    previewable: false,
    resourceType: 'raw',
  },
  'application/x-zip-compressed': {
    extensions: ['.zip'],
    label: 'ZIP Archive',
    magicType: 'zip',
    previewable: false,
    resourceType: 'raw',
  },
});

const CATEGORY_POLICIES = Object.freeze({
  study_material: {
    label: 'Study Materials',
    maxBytes: 10 * MB,
    allowedMimeTypes: [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/csv',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'text/plain',
      'image/png',
      'image/jpeg',
      'image/webp',
      'application/zip',
      'application/x-zip-compressed',
    ],
    defaultAccessLevel: 'restricted',
  },
  assignment: {
    label: 'Assignments & Submissions',
    maxBytes: 10 * MB,
    allowedMimeTypes: [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'text/plain',
      'image/png',
      'image/jpeg',
      'image/webp',
      'application/zip',
      'application/x-zip-compressed',
    ],
    defaultAccessLevel: 'restricted',
  },
  question_bank: {
    label: 'Question Bank Attachments',
    maxBytes: 10 * MB,
    allowedMimeTypes: [
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/webp',
      'text/plain',
      'text/csv',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ],
    defaultAccessLevel: 'restricted',
  },
  announcement: {
    label: 'Announcement Attachments',
    maxBytes: 5 * MB,
    allowedMimeTypes: [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/csv',
      'text/plain',
      'image/png',
      'image/jpeg',
      'image/webp',
    ],
    defaultAccessLevel: 'restricted',
  },
  community: {
    label: 'Batch Community Attachments',
    maxBytes: 5 * MB,
    allowedMimeTypes: [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/csv',
      'text/plain',
      'image/png',
      'image/jpeg',
      'image/webp',
    ],
    defaultAccessLevel: 'restricted',
  },
  profile_avatar: {
    label: 'Profile Avatar',
    maxBytes: 2 * MB,
    allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
    defaultAccessLevel: 'institute',
  },
  institute_branding: {
    label: 'Institute Branding',
    maxBytes: 2 * MB,
    allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
    defaultAccessLevel: 'public_branding',
  },
  general_document: {
    label: 'General Documents',
    maxBytes: 10 * MB,
    allowedMimeTypes: [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/csv',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'text/plain',
      'image/png',
      'image/jpeg',
      'image/webp',
    ],
    defaultAccessLevel: 'private',
  },
});

const sanitizeFilename = (rawName = 'file') => {
  const withoutBackslashes = String(rawName || 'file').replace(/\\/g, '/');
  const rawBase = path.basename(withoutBackslashes);
  const strippedControl = [...rawBase]
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join('')
    .replace(/\.\./g, '_');
  const cleaned = strippedControl
    .replace(/^\.+/, '')
    .replace(/[^\w.\-() ]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);

  const safeName = cleaned || 'file';
  const extension = path.extname(safeName).toLowerCase();
  const baseName = path.basename(safeName, extension).slice(0, 120) || 'file';
  return { safeName, extension, baseName };
};

const hasExecutableMagicHeader = (buffer) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 2) return false;
  // MZ (Windows PE/EXE/DLL) or ELF (\x7fELF) or Mach-O
  if (buffer[0] === 0x4d && buffer[1] === 0x5a) return true;
  if (buffer.length >= 4 && buffer[0] === 0x7f && buffer[1] === 0x45 && buffer[2] === 0x4c && buffer[3] === 0x46) {
    return true;
  }
  return false;
};

const verifyMagicBytes = (buffer, magicType) => {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) return false;
  if (hasExecutableMagicHeader(buffer)) return false;

  switch (magicType) {
    case 'pdf':
      return buffer.length >= 4 && buffer.slice(0, 4).toString('ascii') === '%PDF';
    case 'png':
      return (
        buffer.length >= 8 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47
      );
    case 'jpeg':
      return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case 'webp':
      return (
        buffer.length >= 12 &&
        buffer.slice(0, 4).toString('ascii') === 'RIFF' &&
        buffer.slice(8, 12).toString('ascii') === 'WEBP'
      );
    case 'zip':
      return (
        buffer.length >= 4 &&
        buffer[0] === 0x50 &&
        buffer[1] === 0x4b &&
        (buffer[2] === 0x03 || buffer[2] === 0x05) &&
        (buffer[3] === 0x04 || buffer[3] === 0x06)
      );
    case 'ole':
      return (
        buffer.length >= 4 &&
        buffer[0] === 0xd0 &&
        buffer[1] === 0xcf &&
        buffer[2] === 0x11 &&
        buffer[3] === 0xe0
      );
    case 'text':
      return !buffer.includes(0x00);
    default:
      return false;
  }
};

const validateMetadataAgainstPolicy = ({ originalName, mimeType, sizeBytes, category, instituteMaxBytes }) => {
  const policy = CATEGORY_POLICIES[category];
  if (!policy) {
    throw AppError.badRequest('Unsupported file category.', { code: 'INVALID_FILE_CATEGORY' });
  }

  const numericSize = Number(sizeBytes);
  if (!Number.isFinite(numericSize) || numericSize <= 0) {
    throw AppError.badRequest('Empty files cannot be uploaded.', { code: 'EMPTY_FILE' });
  }

  const effectiveLimit = instituteMaxBytes
    ? Math.min(policy.maxBytes, Number(instituteMaxBytes))
    : policy.maxBytes;

  if (numericSize > effectiveLimit) {
    const limitMb = (effectiveLimit / MB).toFixed(effectiveLimit >= MB ? 1 : 2);
    throw new AppError(413, `File exceeds the ${limitMb} MB limit for ${policy.label}.`, {
      code: 'FILE_TOO_LARGE',
    });
  }

  const normalizedMime = String(mimeType || '').trim().toLowerCase().split(';')[0];
  const { safeName, extension, baseName } = sanitizeFilename(originalName);

  if (DANGEROUS_EXTENSIONS.has(extension) || DANGEROUS_MIME_TYPES.has(normalizedMime)) {
    throw AppError.badRequest('Executable, script, or HTML/SVG files are strictly prohibited for security.', {
      code: 'DANGEROUS_FILE_TYPE',
    });
  }

  const mimeEntry = MIME_CATALOG[normalizedMime];
  if (!mimeEntry || !mimeEntry.extensions.includes(extension)) {
    throw AppError.badRequest('Unsupported file type or mismatched file extension.', {
      code: 'UNSUPPORTED_FILE_TYPE',
    });
  }

  if (!policy.allowedMimeTypes.includes(normalizedMime)) {
    throw AppError.badRequest(`This file type is not permitted under "${policy.label}".`, {
      code: 'CATEGORY_FILE_TYPE_FORBIDDEN',
    });
  }

  return {
    policy,
    mimeEntry,
    normalizedMime,
    safeName,
    extension,
    baseName,
    effectiveLimit,
    sizeBytes: numericSize,
  };
};

const validateUploadCandidate = ({ buffer, originalName, mimeType, sizeBytes, category, instituteMaxBytes }) => {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw AppError.badRequest('No valid file buffer provided.', { code: 'ATTACHMENT_MISSING' });
  }

  const validated = validateMetadataAgainstPolicy({
    originalName,
    mimeType,
    sizeBytes: sizeBytes ?? buffer.length,
    category,
    instituteMaxBytes,
  });

  if (!verifyMagicBytes(buffer, validated.mimeEntry.magicType)) {
    throw AppError.badRequest('File binary contents do not match the declared file type.', {
      code: 'INVALID_FILE_SIGNATURE',
    });
  }

  const checksumSha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const uniqueSuffix = crypto.randomBytes(6).toString('hex');
  const storedName = `${validated.baseName}_${uniqueSuffix}${validated.extension}`.slice(0, 240);

  return {
    ...validated,
    sizeBytes: buffer.length,
    checksumSha256,
    storedName,
  };
};

const getSupportedCategoriesSummary = () =>
  Object.entries(CATEGORY_POLICIES).map(([key, p]) => ({
    category: key,
    label: p.label,
    maxBytes: p.maxBytes,
    defaultAccessLevel: p.defaultAccessLevel,
    allowedExtensions: [...new Set(p.allowedMimeTypes.flatMap((m) => MIME_CATALOG[m]?.extensions || []))],
    allowedMimeTypes: [...p.allowedMimeTypes],
  }));

module.exports = {
  MB,
  MAX_MULTIPART_BYTES,
  CATEGORY_POLICIES,
  MIME_CATALOG,
  DANGEROUS_EXTENSIONS,
  DANGEROUS_MIME_TYPES,
  sanitizeFilename,
  verifyMagicBytes,
  validateMetadataAgainstPolicy,
  validateUploadCandidate,
  getSupportedCategoriesSummary,
};
