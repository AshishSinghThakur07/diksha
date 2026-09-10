# Internationalization (i18n) Strategy

> **Note:** NOT fully implemented in Module 00 — architecture prepared only.

## Languages
- **Primary:** English
- **Secondary:** Hindi (Primarily to support parents and certain student demographics).

## Architecture
- Centralized translation resources located in `src/locales/`.
- **Directory Structure:**
  - `src/locales/en/common.json`
  - `src/locales/hi/common.json`
- Namespaces are used to split translations by domain.

## Translation Approach
- **Key-based translations:** Use keys like `t('dashboard.welcome')`. Do NOT use content-based mapping.
- **String Rules:** NO hardcoded user-facing strings in components. All strings must be drawn from translation files.
- **Pluralization:** Use ICU message format.

## Formatting (India Specific)
- **Date/Time:** Use `Intl.DateTimeFormat`. Formats should follow Indian standards (DD/MM/YYYY, 12-hour).
- **Numbers:** Use `Intl.NumberFormat`. Support Indian numbering system (Lakhs, Crores).
- **Currency:** INR (₹) with proper Indian formatting.
- **RTL:** Not needed currently (English and Hindi are LTR).

## Dynamic Content
- Server-provided content remains in its original language.
- User-generated content is not translated.

## Workflow & Fallbacks
- English first → Hindi translation → Review process.
- If a Hindi translation is missing, the system must gracefully fall back to English.

## URL Strategy
- Decision deferred. Options include path-based (`/en/`, `/hi/`) or cookie/header-based locale resolution.
