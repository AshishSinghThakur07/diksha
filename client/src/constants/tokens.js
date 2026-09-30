// client/src/constants/tokens.js
// DIKSHA Design System — Foundational Design Tokens
// Distinguishes between DIKSHA platform tokens and dynamic tenant branding

export const COLOR_TOKENS = {
  // ── DIKSHA Brand / Primary Palette ──────────────────────────────
  primary: {
    50: '#eff6ff',
    100: '#dbeafe',
    200: '#bfdbfe',
    300: '#93c5fd',
    400: '#60a5fa',
    500: '#3b82f6',
    600: '#2563eb', // Default Brand Accent
    700: '#1d4ed8',
    800: '#1e40af', // Core Platform Navy
    900: '#1e3a8a',
    950: '#172554',
  },

  // ── Secondary / Slate Neutrals ───────────────────────────────────
  neutral: {
    50: '#f8fafc',
    100: '#f1f5f9',
    200: '#e2e8f0',
    300: '#cbd5e1',
    400: '#94a3b8',
    500: '#64748b',
    600: '#475569',
    700: '#334155',
    800: '#1e293b',
    900: '#0f172a',
    950: '#020617',
  },

  // ── Surface & Backgrounds ─────────────────────────────────────────
  background: {
    default: '#f8fafc',
    subtle: '#f1f5f9',
    surface: '#ffffff',
    elevated: '#ffffff',
    overlay: 'rgba(15, 23, 42, 0.5)',
  },

  // ── Borders ───────────────────────────────────────────────────────
  border: {
    subtle: '#f1f5f9',
    default: '#e2e8f0',
    strong: '#cbd5e1',
    interactive: '#94a3b8',
  },

  // ── Text Hierarchy ────────────────────────────────────────────────
  text: {
    primary: '#0f172a',
    secondary: '#475569',
    muted: '#64748b',
    inverse: '#ffffff',
    brand: '#1d4ed8',
  },

  // ── Semantic Status Colors ────────────────────────────────────────
  success: {
    50: '#f0fdf4',
    100: '#dcfce7',
    500: '#22c55e',
    600: '#16a34a',
    700: '#15803d',
  },
  warning: {
    50: '#fffbeb',
    100: '#fef3c7',
    500: '#f59e0b',
    600: '#d97706',
    700: '#b45309',
  },
  error: {
    50: '#fef2f2',
    100: '#fee2e2',
    500: '#ef4444',
    600: '#dc2626',
    700: '#b91c1c',
  },
  info: {
    50: '#eff6ff',
    100: '#e0f2fe',
    500: '#0ea5e9',
    600: '#0284c7',
    700: '#0369a1',
  },
};

// ── Typography Scale ───────────────────────────────────────────────
export const TYPOGRAPHY_TOKENS = {
  fontFamily: {
    sans: 'Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    mono: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  },
  scale: {
    display: { size: '2.5rem', lineHeight: '1.2', weight: '700', letterSpacing: '-0.025em' }, // 40px
    h1: { size: '2rem', lineHeight: '1.25', weight: '700', letterSpacing: '-0.02em' },        // 32px
    h2: { size: '1.5rem', lineHeight: '1.3', weight: '600', letterSpacing: '-0.015em' },      // 24px
    h3: { size: '1.25rem', lineHeight: '1.4', weight: '600', letterSpacing: '-0.01em' },      // 20px
    h4: { size: '1.125rem', lineHeight: '1.45', weight: '600', letterSpacing: '0' },          // 18px
    bodyLarge: { size: '1.125rem', lineHeight: '1.5', weight: '400' },                        // 18px
    body: { size: '1rem', lineHeight: '1.5', weight: '400' },                                 // 16px
    bodySmall: { size: '0.875rem', lineHeight: '1.45', weight: '400' },                       // 14px
    caption: { size: '0.75rem', lineHeight: '1.4', weight: '500' },                           // 12px
    label: { size: '0.875rem', lineHeight: '1.25', weight: '500' },                           // 14px
  },
};

// ── Spacing Scale (in rems & px reference) ─────────────────────────
export const SPACING_TOKENS = {
  1: '0.25rem',  // 4px
  2: '0.5rem',   // 8px
  3: '0.75rem',  // 12px
  4: '1rem',     // 16px
  5: '1.25rem',  // 20px
  6: '1.5rem',   // 24px
  8: '2rem',     // 32px
  10: '2.5rem',  // 40px
  12: '3rem',    // 48px
  16: '4rem',    // 64px
};

// ── Border Radii ───────────────────────────────────────────────────
export const RADIUS_TOKENS = {
  none: '0',
  sm: '0.25rem',   // 4px
  md: '0.375rem',  // 6px
  lg: '0.5rem',    // 8px
  xl: '0.75rem',   // 12px
  '2xl': '1rem',   // 16px
  full: '9999px',
};

// ── Elevation / Box Shadows ────────────────────────────────────────
export const SHADOW_TOKENS = {
  sm: '0 1px 2px 0 rgb(0 0 0 / 0.05)',
  md: '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)',
  lg: '0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)',
  card: '0 1px 3px 0 rgb(0 0 0 / 0.07), 0 1px 2px -1px rgb(0 0 0 / 0.05)',
  elevated: '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)',
};

// ── Transitions & Motion ───────────────────────────────────────────
export const MOTION_TOKENS = {
  duration: {
    fast: '150ms',
    normal: '200ms',
    slow: '300ms',
  },
  timing: {
    easeOut: 'cubic-bezier(0, 0, 0.2, 1)',
    easeInOut: 'cubic-bezier(0.4, 0, 0.2, 1)',
  },
};
