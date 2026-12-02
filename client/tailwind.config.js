const tone = (name) => `rgb(var(--${name}) / <alpha-value>)`;
const scale = (name) => Object.fromEntries([50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]
  .map((step) => [step, tone(`${name}-${step}`)]));
const neutral = scale('ui');

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './index.html',
    './src/**/*.{js,jsx}',
  ],
  theme: {
    extend: {
      colors: {
        primary: scale('ui-action'),
        canvas: tone('ui-50'),
        surface: tone('ui-surface'),
        ink: tone('ui-900'),
        muted: tone('ui-500'),
        line: tone('ui-200'),
        inverse: tone('ui-inverse'),
        // Legacy class names retain their contrast tiers while individual views migrate to semantic names.
        ...Object.fromEntries(['slate', 'gray', 'zinc', 'neutral', 'stone', 'red', 'orange', 'amber', 'yellow', 'lime', 'green',
          'emerald', 'teal', 'cyan', 'sky', 'blue', 'indigo', 'violet', 'purple', 'fuchsia', 'pink', 'rose'].map((name) => [name, neutral])),
        // Dynamic Tenant Brand Accent (configurable per institute)
        brand: {
          DEFAULT: 'var(--brand-primary, #1e40af)',
          hover: 'var(--brand-primary-hover, #1d4ed8)',
          light: 'var(--brand-primary-light, #eff6ff)',
          text: 'var(--brand-primary-text, #ffffff)',
        },
      },
      backgroundColor: { white: tone('ui-surface') },
      gradientColorStops: { white: tone('ui-surface') },
      textColor: { white: tone('ui-inverse') },
      fontFamily: {
        sans: ['Geist Variable', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
      },
      boxShadow: {
        card: 'var(--ui-shadow-card)',
        'card-hover': 'var(--ui-shadow-hover)',
        soft: 'var(--ui-shadow-hover)',
        elevated: 'var(--ui-shadow-overlay)',
      },
      borderRadius: {
        xl: '0.75rem',
        '2xl': '1rem',
        '3xl': '1.5rem',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideDown: {
          '0%': { transform: 'translateY(-8px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        slideUp: {
          '0%': { transform: 'translateY(8px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        drawerLeft: { from: { transform: 'translateX(-1.25rem)', opacity: '0.75' }, to: { transform: 'translateX(0)', opacity: '1' } },
        drawerRight: { from: { transform: 'translateX(1.25rem)', opacity: '0.75' }, to: { transform: 'translateX(0)', opacity: '1' } },
      },
      animation: {
        fadeIn: 'fadeIn 180ms cubic-bezier(0, 0, 0.2, 1)',
        slideDown: 'slideDown 200ms cubic-bezier(0, 0, 0.2, 1)',
        slideUp: 'slideUp 200ms cubic-bezier(0, 0, 0.2, 1)',
        drawerLeft: 'drawerLeft 240ms cubic-bezier(0, 0, 0.2, 1)',
        drawerRight: 'drawerRight 240ms cubic-bezier(0, 0, 0.2, 1)',
      },
    },
  },
  plugins: [],
};
