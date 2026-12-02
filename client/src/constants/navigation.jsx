// client/src/constants/navigation.jsx
import React from 'react';
import { ClipboardList, Palette } from 'lucide-react';
import { isImplementedNavPath } from './implementedRoutes';

// Common SVG Icons
const Icons = {
  Dashboard: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
    </svg>
  ),
  Branches: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
    </svg>
  ),
  Batches: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
    </svg>
  ),
  Students: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
    </svg>
  ),
  Courses: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
    </svg>
  ),
  Teachers: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
    </svg>
  ),
  Parents: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  ),
  Users: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M5.121 17.804A13.937 13.937 0 0112 16c2.5 0 4.847.655 6.879 1.804M15 10a3 3 0 11-6 0 3 3 0 016 0zm6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  ),
  Sessions: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
    </svg>
  ),
  Attendance: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
    </svg>
  ),
  Assessments: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
    </svg>
  ),
  Fees: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
    </svg>
  ),
  Analytics: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
    </svg>
  ),
  Announcements: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
    </svg>
  ),
  Communities: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M17 8h2a2 2 0 012 2v6a2 2 0 01-2 2h-2v4l-4-4H9a1.994 1.994 0 01-1.414-.586m0 0L11 14h4a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2v4l.586-.586z" />
    </svg>
  ),
  Settings: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  ),
  Subscription: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
    </svg>
  ),
  Plans: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
    </svg>
  ),
  StudyMaterial: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
    </svg>
  ),
  Files: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
    </svg>
  ),
  Notifications: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
    </svg>
  ),
};

// Items are declared as plain data; availability is derived below from the list of routes that really exist.
const RAW_NAVIGATION = {
  // ── 1. OWNER ───────────────────────────────────────────────────
  owner: [
    { label: 'Overview',      path: '/institute/dashboard',  icon: Icons.Dashboard },
    { label: 'Branches',      path: '/dashboard/branches',    icon: Icons.Branches },
    { label: 'Sessions',      path: '/dashboard/academic-sessions', icon: Icons.Sessions },
    { label: 'Courses',       path: '/dashboard/courses',     icon: Icons.Courses },
    { label: 'Subjects',      path: '/dashboard/subjects',    icon: Icons.Courses },
    { label: 'Batches',       path: '/dashboard/batches',     icon: Icons.Batches },
    { label: 'Timetable',     path: '/dashboard/timetables',  icon: Icons.Sessions },
    { label: 'Students',      path: '/dashboard/students',    icon: Icons.Students },
    { label: 'Parents',       path: '/dashboard/parents',     icon: Icons.Parents },
    { label: 'Teachers',      path: '/dashboard/teachers',    icon: Icons.Teachers },
    { label: 'Users',         path: '/dashboard/users',       icon: Icons.Users },
    { label: 'Attendance',    path: '/dashboard/attendance',  icon: Icons.Attendance },
    { label: 'Assessments',   path: '/dashboard/assessments', icon: Icons.Assessments },
    { label: 'Fees & Finance',path: '/dashboard/fees',        icon: Icons.Fees },
    { label: 'Analytics',     path: '/dashboard/analytics',   icon: Icons.Analytics },
    { label: 'Announcements', path: '/dashboard/announcements', icon: Icons.Announcements },
    { label: 'Communities',   path: '/dashboard/communities', icon: Icons.Communities },
    { label: 'Files',         path: '/dashboard/files',        icon: Icons.Files },
    { label: 'Study Material',path: '/dashboard/material',     icon: Icons.StudyMaterial },
    { label: 'Assignments',   path: '/dashboard/assignments',  icon: Icons.Assessments },
    { label: 'Question Bank', path: '/dashboard/question-bank', icon: Icons.StudyMaterial },
    { label: 'Quizzes',       path: '/dashboard/quizzes',       icon: Icons.Assessments },
    { label: 'Results',       path: '/dashboard/results',       icon: Icons.Analytics },
    { label: 'Student Insights', path: '/dashboard/student-analytics', icon: Icons.Analytics },
    { label: 'Batch Analytics', path: '/dashboard/batch-analytics', icon: Icons.Analytics },
    { label: 'Notifications', path: '/dashboard/notifications', icon: Icons.Notifications },
    { label: 'Subscription',  path: '/dashboard/subscription', icon: Icons.Subscription },
    { label: 'Branding & domain', path: '/dashboard/branding', icon: <Palette className="h-5 w-5" /> },
    { label: 'Settings',      path: '/dashboard/settings',    icon: Icons.Settings },
  ],

  // ── 1b. PLATFORM (DIKSHA team) — plans and every institute's subscription; the server restricts these to platform administrators
  super_admin: [
    { label: 'Overview',      path: '/platform/dashboard',    icon: Icons.Dashboard },
    { label: 'Institutes',     path: '/platform/institutes',   icon: Icons.Branches },
    { label: 'Plans',         path: '/platform/plans',         icon: Icons.Plans },
    { label: 'Subscriptions', path: '/platform/subscriptions', icon: Icons.Subscription },
    { label: 'SaaS analytics', path: '/platform/analytics',   icon: Icons.Analytics },
    { label: 'Audit log',     path: '/platform/audit',         icon: <ClipboardList className="h-5 w-5" /> },
    { label: 'Platform settings', path: '/platform/configuration', icon: Icons.Settings },
  ],

  // ── 2. ADMIN ───────────────────────────────────────────────────
  admin: [
    { label: 'Overview',      path: '/branch/dashboard',     icon: Icons.Dashboard },
    { label: 'Branches',      path: '/dashboard/branches',    icon: Icons.Branches },
    { label: 'Sessions',      path: '/dashboard/academic-sessions', icon: Icons.Sessions },
    { label: 'Courses',       path: '/dashboard/courses',     icon: Icons.Courses },
    { label: 'Subjects',      path: '/dashboard/subjects',    icon: Icons.Courses },
    { label: 'Batches',       path: '/dashboard/batches',     icon: Icons.Batches },
    { label: 'Timetable',     path: '/dashboard/timetables',  icon: Icons.Sessions },
    { label: 'Students',      path: '/dashboard/students',    icon: Icons.Students },
    { label: 'Parents',       path: '/dashboard/parents',     icon: Icons.Parents },
    { label: 'Teachers',      path: '/dashboard/teachers',    icon: Icons.Teachers },
    { label: 'Attendance',    path: '/dashboard/attendance',  icon: Icons.Attendance },
    { label: 'Analytics',     path: '/dashboard/analytics',   icon: Icons.Analytics },
    { label: 'Announcements', path: '/dashboard/announcements', icon: Icons.Announcements },
    { label: 'Communities',   path: '/dashboard/communities', icon: Icons.Communities },
    { label: 'Files',         path: '/dashboard/files',        icon: Icons.Files },
    { label: 'Study Material',path: '/dashboard/material',     icon: Icons.StudyMaterial },
    { label: 'Assignments',   path: '/dashboard/assignments',  icon: Icons.Assessments },
    { label: 'Question Bank', path: '/dashboard/question-bank', icon: Icons.StudyMaterial },
    { label: 'Quizzes',       path: '/dashboard/quizzes',       icon: Icons.Assessments },
    { label: 'Results',       path: '/dashboard/results',       icon: Icons.Analytics },
    { label: 'Student Insights', path: '/dashboard/student-analytics', icon: Icons.Analytics },
    { label: 'Batch Analytics', path: '/dashboard/batch-analytics', icon: Icons.Analytics },
    { label: 'Notifications', path: '/dashboard/notifications', icon: Icons.Notifications },
    { label: 'Assessments',   path: '/dashboard/assessments', icon: Icons.Assessments },
    { label: 'Fees & Finance',path: '/dashboard/fees',        icon: Icons.Fees },
    { label: 'Settings',      path: '/dashboard/settings',    icon: Icons.Settings },
  ],

  // ── 3. TEACHER ─────────────────────────────────────────────────
  teacher: [
    { label: 'My Classes',    path: '/dashboard',            icon: Icons.Dashboard },
    { label: 'Timetable',     path: '/dashboard/timetables', icon: Icons.Sessions },
    { label: 'My Batches',    path: '/dashboard/batches',     icon: Icons.Batches },
    { label: 'Attendance',    path: '/dashboard/attendance',  icon: Icons.Attendance },
    { label: 'Analytics',     path: '/dashboard/analytics',   icon: Icons.Analytics },
    { label: 'Announcements', path: '/dashboard/announcements', icon: Icons.Announcements },
    { label: 'Communities',   path: '/dashboard/communities', icon: Icons.Communities },
    { label: 'Files',         path: '/dashboard/files',        icon: Icons.Files },
    { label: 'Assessments',   path: '/dashboard/assessments', icon: Icons.Assessments },
    { label: 'Study Material',path: '/dashboard/material',    icon: Icons.StudyMaterial },
    { label: 'Assignments',   path: '/dashboard/assignments',  icon: Icons.Assessments },
    { label: 'Question Bank', path: '/dashboard/question-bank', icon: Icons.StudyMaterial },
    { label: 'Quizzes',       path: '/dashboard/quizzes',       icon: Icons.Assessments },
    { label: 'Results',       path: '/dashboard/results',       icon: Icons.Analytics },
    { label: 'Student Insights', path: '/dashboard/student-analytics', icon: Icons.Analytics },
    { label: 'Batch Analytics', path: '/dashboard/batch-analytics', icon: Icons.Analytics },
    { label: 'Notifications', path: '/dashboard/notifications', icon: Icons.Notifications },
  ],

  // ── 4. STUDENT ─────────────────────────────────────────────────
  student: [
    { label: 'Dashboard',     path: '/dashboard',            icon: Icons.Dashboard },
    { label: 'Learning Hub',  path: '/dashboard/learn',      icon: Icons.StudyMaterial },
    { label: 'Timetable',     path: '/dashboard/timetables', icon: Icons.Sessions },
    { label: 'My Batch',      path: '/dashboard/batch',       icon: Icons.Batches },
    { label: 'Attendance',    path: '/dashboard/attendance',  icon: Icons.Attendance },
    { label: 'Analytics',     path: '/dashboard/analytics',   icon: Icons.Analytics },
    { label: 'Announcements', path: '/dashboard/announcements', icon: Icons.Announcements },
    { label: 'Communities',   path: '/dashboard/communities', icon: Icons.Communities },
    { label: 'Files',         path: '/dashboard/files',        icon: Icons.Files },
    { label: 'Tests & Scores',path: '/dashboard/assessments', icon: Icons.Assessments },
    { label: 'Quizzes',       path: '/dashboard/quizzes',     icon: Icons.Assessments },
    { label: 'Results',       path: '/dashboard/results',     icon: Icons.Analytics },
    { label: 'Performance',   path: '/dashboard/student-analytics', icon: Icons.Analytics },
    { label: 'Study Material',path: '/dashboard/material',    icon: Icons.StudyMaterial },
    { label: 'Assignments',   path: '/dashboard/assignments',  icon: Icons.Assessments },
    { label: 'Notifications', path: '/dashboard/notifications', icon: Icons.Notifications },
    { label: 'Fee Status',    path: '/dashboard/fees',        icon: Icons.Fees },
  ],

  // ── 5. PARENT ──────────────────────────────────────────────────
  parent: [
    { label: 'Child Progress',path: '/dashboard',            icon: Icons.Dashboard },
    { label: 'Timetable',     path: '/dashboard/timetables', icon: Icons.Sessions },
    { label: 'Attendance',    path: '/dashboard/attendance',  icon: Icons.Attendance },
    { label: 'Analytics',     path: '/dashboard/analytics',   icon: Icons.Analytics },
    { label: 'Announcements', path: '/dashboard/announcements', icon: Icons.Announcements },
    { label: 'Communities',   path: '/dashboard/communities', icon: Icons.Communities },
    { label: 'Study Material',path: '/dashboard/material',    icon: Icons.StudyMaterial },
    { label: 'Assignments',   path: '/dashboard/assignments',  icon: Icons.Assessments },
    { label: 'Notifications', path: '/dashboard/notifications', icon: Icons.Notifications },
    { label: 'Test Reports',  path: '/dashboard/assessments', icon: Icons.Assessments },
    { label: 'Quizzes',       path: '/dashboard/quizzes',     icon: Icons.Assessments },
    { label: 'Results',       path: '/dashboard/results',     icon: Icons.Analytics },
    { label: 'Child Analytics', path: '/dashboard/student-analytics', icon: Icons.Analytics },
    { label: 'Fee Payments',  path: '/dashboard/fees',        icon: Icons.Fees },
  ],
};

/**
 * The sidebar by stored role. Each item carries `comingSoon`: true when its route does not exist yet, so the sidebar renders it as a
 * disabled item instead of a link that would drop the user on the home page.
 */
export const NAVIGATION_CONFIG = Object.freeze(
  Object.fromEntries(
    Object.entries(RAW_NAVIGATION).map(([role, items]) => [
      role,
      Object.freeze(items.map((item) => Object.freeze({ ...item, comingSoon: !isImplementedNavPath(item.path) }))),
    ])
  )
);
