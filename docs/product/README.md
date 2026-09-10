# Product Constitution

This document defines the overarching product vision, target audience, and core principles of the DIKSHA platform.

## Product Vision

To build a highly scalable, accessible, and comprehensive SaaS platform for coaching institutes in India, streamlining their administrative, academic, and communication workflows.

## Product Name

**DIKSHA** (दीक्षा — signifying initiation, preparation, and learning).

## Target Users

The platform serves multiple distinct user personas:
- **Institute Owners / SUPER_ADMIN**: High-level platform oversight.
- **Institute Admins**: Manage business operations, multiple branches, and billing.
- **Branch Admins**: Manage day-to-day operations of a specific physical location.
- **Tutors**: Manage class schedules, attendance, and student performance.
- **Students**: Access learning materials, schedules, and track their own progress.
- **Parents**: Monitor attendance, performance, and fee status of their children.

## Product Principles

- **Scalable**: Built to support thousands of institutes and millions of students.
- **Secure**: Uncompromising data privacy and isolation between tenant institutes.
- **Mobile-first**: Designed primarily for mobile devices, acknowledging internet usage patterns in India.
- **Responsive**: Adapts perfectly to any screen size.
- **Fast**: Optimized for low-bandwidth networks (PWA caching, Edge deployment).
- **Accessible**: Usable by people with diverse abilities.
- **Maintainable**: Clean codebase architecture for long-term sustainability.
- **Modular**: Features are built independently to allow flexible SaaS pricing tiers.
- **Multi-tenant**: Shared infrastructure with strict logical isolation.
- **India-focused**: Tailored to local needs (e.g., Hindi support, specific fee structures).
- **Cost-efficient**: Leveraging serverless technologies (Vercel, Supabase) to keep operational costs low.
- **Production-ready**: Built with enterprise-grade standards from day one.

## User Role Definitions (Conceptual)

- **SUPER_ADMIN**: Platform maintainer. Manages onboarding of new institutes and platform-wide settings.
- **INSTITUTE_ADMIN**: Full administrative control over a single coaching business entity.
- **BRANCH_ADMIN**: Operational control restricted to a specific branch location.
- **TUTOR**: Academic control restricted to assigned batches.
- **STUDENT**: Consumer of educational content and schedules.
- **PARENT**: Observer of linked student activity.

## Future Module Roadmap (Planned Capabilities)

*(Note: These are planned modules, not currently implemented)*
- Attendance Tracking System
- Fee Management & Payment Gateway Integration
- Exam & Result Management
- Assignment & Homework Tracking
- Real-time Communication / Announcements
- Resource / Material Sharing
- Analytics & Reporting Dashboard

## Language Strategy

- **English-first**: Primary language for the interface, tutors, and admin workflows.
- **Hindi**: Secondary language support targeted primarily at the Parent and Student interfaces to increase accessibility.

## Free-First Infrastructure Policy

- Utilize generous free tiers of services (Vercel, Supabase) during development and early adoption phases to minimize initial capital expenditure.

## Change Control Process

- All significant architectural or product changes must be documented and reviewed against these product principles before implementation.
