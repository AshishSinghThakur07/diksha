// server/src/subscription/catalog.js
// The ENTITLEMENT CATALOG: the only keys a plan may grant. Nothing else in the code base hard-codes a plan's
// capabilities; React components render whatever the API returns from this registry.
//
//   boolean  '<feature>.enabled'   → a capability is on/off
//   number   '<resource>.max'      → a limit (integer; `null` = unlimited)
//
// `meter` names the usage meter (subscription/usage.js) that counts consumption of a numeric resource,
// or null when nothing can be counted yet (e.g. storage before a file-storage module exists).
//
// Adding a capability = adding an entry here. No schema change, no migration.
// Permission ≠ entitlement: `student.create` (who may) and `students.max` (how many the plan allows) are separate checks.

const ENTITLEMENT_CATALOG = Object.freeze({
  'branches.max': Object.freeze({
    type: 'number', label: 'Branches', unit: 'branches', meter: 'branches',
    description: 'Active and suspended branches (archived branches are not counted).',
  }),
  'students.max': Object.freeze({
    type: 'number', label: 'Students', unit: 'students', meter: 'students',
    description: 'Enrolled students (active, inactive or suspended). Completed, withdrawn and archived students are not counted.',
  }),
  'tutors.max': Object.freeze({
    type: 'number', label: 'Tutors', unit: 'tutors', meter: 'tutors',
    description: 'Tutor accounts.',
  }),
  'admins.max': Object.freeze({
    type: 'number', label: 'Administrators', unit: 'administrators', meter: 'admins',
    description: 'Institute and branch administrator accounts.',
  }),
  'storage.max': Object.freeze({
    type: 'number', label: 'Storage', unit: 'MB', meter: 'storage', defaultLimit: null,
    description: 'File storage in megabytes.',
  }),
  'batches.max': Object.freeze({
    type: 'number', label: 'Batches', unit: 'batches', meter: 'batches', defaultLimit: null,
    description: 'Batches that have not been archived.',
  }),
  'white_label.enabled': Object.freeze({
    type: 'boolean', label: 'White-label branding', description: 'Customize the institute workspace and its brand assets.',
  }),
  'online_classes.enabled': Object.freeze({
    type: 'boolean', label: 'Online classes', description: 'Run classes online.',
  }),
  'advanced_reports.enabled': Object.freeze({
    type: 'boolean', label: 'Advanced reports', description: 'Detailed analytics and exports.',
  }),
  'ai_assistant.enabled': Object.freeze({
    type: 'boolean', label: 'AI assistant', description: 'AI-powered assistance features.',
  }),
});

const ENTITLEMENT_KEYS = Object.freeze(Object.keys(ENTITLEMENT_CATALOG));

const MAX_LIMIT = 1_000_000_000;

const isCatalogKey = (key) => typeof key === 'string' && Object.hasOwn(ENTITLEMENT_CATALOG, key);

/** Catalog entry for a key, or null. (Object.hasOwn: "constructor" / "__proto__" are not keys.) */
const catalogEntry = (key) => (isCatalogKey(key) ? ENTITLEMENT_CATALOG[key] : null);

/** The catalog as an ordered array for the API/UI: [{ key, type, label, unit?, description, meter }]. */
const listCatalog = () =>
  ENTITLEMENT_KEYS.map((key) => ({
    key,
    type: ENTITLEMENT_CATALOG[key].type,
    label: ENTITLEMENT_CATALOG[key].label,
    unit: ENTITLEMENT_CATALOG[key].unit || null,
    description: ENTITLEMENT_CATALOG[key].description || '',
    metered: !!ENTITLEMENT_CATALOG[key].meter,
  }));

module.exports = { ENTITLEMENT_CATALOG, ENTITLEMENT_KEYS, MAX_LIMIT, isCatalogKey, catalogEntry, listCatalog };
