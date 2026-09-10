# Responsive Design Standard

## Mobile-First Approach
Design all UIs for mobile screens first, then progressively enhance for larger screens.

## Breakpoints
- `xs`: 375px (Small phones)
- `sm`: 640px (Large phones)
- `md`: 768px (Tablets)
- `lg`: 1024px (Laptops)
- `xl`: 1280px (Desktops)
- `2xl`: 1536px (Large desktops)

*(Uses standard Tailwind responsive prefixes: `sm:`, `md:`, `lg:`, `xl:`, `2xl:`)*

## Layout Patterns per Breakpoint
- **xs-sm:** Single column, bottom navigation, full-width cards, hamburger menus for secondary links.
- **md:** Two columns where appropriate, side navigation possible, split views.
- **lg+:** Multi-column layouts, persistent sidebar navigation, full data tables, dashboard grids.

## UI Requirements
- **Touch Targets:** Minimum 44x44px for all interactive elements on mobile.
- **Typography Scaling:** Use fluid typography or breakpoint-based sizing.
- **Images:** Responsive images, lazy loading, appropriate formats (WebP).
- **Tables:** Horizontal scroll on mobile, or implement a card-view alternative for narrow screens.
- **Forms:** Stack inputs vertically on mobile. Use inline inputs on desktop where appropriate.
- **Navigation:** Bottom tabs for primary mobile navigation → transitions to a sidebar on desktop.

## Testing
- Use Chrome DevTools device mode for initial testing.
- Real device testing is mandatory for critical flows.
