# Accessibility Standard

**Target:** WCAG 2.1 AA

## Semantic HTML
- Use proper heading hierarchy (`<h1>` through `<h6>`).
- Use structural landmarks (`<nav>`, `<main>`, `<aside>`, `<header>`, `<footer>`).
- Use correct list and table markup.

## Keyboard Navigation
- All interactive elements must be focusable.
- Ensure a logical tab order.
- Provide a "skip to main content" link.
- Ensure there are no keyboard traps.

## Focus States
- Visible focus indicators on all interactive elements.
- Custom focus styles should match the design system but remain highly visible.

## Labels & Forms
- All form inputs must have associated `<label>` elements.
- Use `aria-label` for icon-only buttons.
- Use `<fieldset>` and `<legend>` for grouped inputs (e.g., radio button groups).
- Clear error messages linked to fields using `aria-describedby`.
- Indicate required fields.

## Contrast & Color
- **Contrast ratio:** Minimum 4.5:1 for normal text, 3:1 for large text.
- Verify with contrast checker tools.
- **Never use color alone** to convey information.

## Screen Reader Support
- Meaningful `alt` text for images. Leave empty (`alt=""`) for purely decorative images.
- Use `aria-live` for dynamic content updates.
- Announce route changes in the SPA/Next.js router.

## Motion & Media
- Respect `prefers-reduced-motion` CSS media query.
- Provide pause controls for animations or auto-playing content.

## Language
- Ensure `lang` attribute is set on the `<html>` element.
- Use `lang` attributes on content that switches language.

## Testing
- Automated: axe-core, Lighthouse accessibility audit.
- Manual: Keyboard-only testing, basic screen reader testing (NVDA/VoiceOver).
