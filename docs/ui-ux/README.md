# UI/UX Constitution

This document outlines the design principles, guidelines, and standards for the DIKSHA platform interface.

## Design Philosophy

- **Modern**: Clean aesthetics, utilizing current web design trends without being overly trendy.
- **Professional**: Inspires trust for educational institutions and parents.
- **Clean**: Focus on content and tasks; minimize visual noise.
- **Premium**: High-quality interactions and polished components.
- **Education-focused**: Prioritize readability and clear data presentation.

## Three Experience Tiers

1.  **Student/Tutor Experience**: Modern SaaS feel, English-first, feature-rich dashboards, engaging interfaces.
2.  **Parent Experience**: Simple, intuitive, bilingual (Hindi + English), large touch targets, clear information hierarchy emphasizing student progress.
3.  **Admin Experience**: Information-dense, organized tables and forms, optimized for efficient complex workflows and data management.

## Color System

- **Primary**: Trustworthy Blue (used for main actions, branding).
- **Secondary**: Complementary shades for secondary UI elements.
- **Accent**: Used sparingly to draw attention to critical elements.
- **Semantic**:
    - Success: Green
    - Warning: Yellow/Orange
    - Error: Red
    - Info: Light Blue
- **Neutrals**: Grays for text, backgrounds, and borders to create depth and hierarchy.

## Typography Scale

- Uses a structured scale for consistency:
    - Heading 1-6 (h1 to h6)
    - Body (standard text)
    - Small (secondary text)
    - Caption (tertiary text, metadata)

## Spacing System

- Built on a **4px base unit** (e.g., 4px, 8px, 16px, 24px, 32px) to ensure consistent rhythm and alignment across the UI.

## Component Design Principles

- **Consistent**: Components behave and look the same across the application.
- **Composable**: Build complex UIs from smaller, reusable building blocks.
- **Accessible**: Comply with WCAG standards (keyboard navigation, ARIA attributes, color contrast).
- **Responsive**: Adapt seamlessly to mobile, tablet, and desktop screens.

## Icon Strategy

- **Lucide Icons** are the standard icon set. They are clean, scalable, and consistent.

## Form Design Patterns

- Clear labels.
- Inline validation and immediate feedback.
- Group related fields logically.
- Distinguish between primary and secondary actions (e.g., 'Save' vs 'Cancel').

## Table/List Design Patterns

- Used for displaying dense data (Admin views).
- Implement sticky headers, clear pagination, and intuitive sorting/filtering controls.

## Navigation Patterns

- **Desktop**: Persistent side navigation (sidebar) for main modules.
- **Mobile**: Bottom navigation bar for primary routes, hamburger menu for secondary options.

## State Designs

- **Empty State**: Friendly illustrations and clear call-to-actions when no data is present.
- **Loading State**: Skeleton screens (preferred) or spinners to indicate background processing.
- **Error State**: Clear, non-technical explanations of what went wrong and how to recover.

## Modal/Dialog/Toast Design

- **Modals**: Used for focused tasks requiring immediate attention.
- **Toasts**: Used for transient success/error notifications (non-blocking).

## Mobile-First Design Process

- Design and build the mobile layout first, then progressively enhance the UI for larger screens using Tailwind's responsive breakpoints (`sm:`, `md:`, `lg:`).
