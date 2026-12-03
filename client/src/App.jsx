// client/src/App.jsx
// Root component — React Router + Auth Provider + Toast Provider + PWA + Route definitions

import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './utils/queryClient';
import { AuthProvider, useAuth } from './context/AuthContext';
import { BranchProvider } from './context/BranchContext';
import { SubscriptionProvider } from './context/SubscriptionContext';
import { ToastProvider } from './components/feedback/Toast';
import { OfflineBanner } from './components/feedback/OfflineBanner';
import { RouteLoadBoundary } from './components/feedback/RouteLoadBoundary';
import { PwaInstallPrompt } from './components/feedback/PwaInstallPrompt';
import { UpdateAvailablePrompt } from './components/feedback/UpdateAvailablePrompt';

// Pages
import HomePage from './pages/HomePage';
import { WorkspaceFavicon } from './components/ui/WorkspaceFavicon';
import { PlatformOnly } from './components/layout/PlatformOnly';

const LoginPage = React.lazy(() => import('./pages/LoginPage'));
const SignupPage = React.lazy(() => import('./pages/SignupPage'));
const ForgotPasswordPage = React.lazy(() => import('./pages/ForgotPasswordPage'));
const ResetPasswordPage = React.lazy(() => import('./pages/ResetPasswordPage'));
const ProfilePage = React.lazy(() => import('./pages/ProfilePage'));
const DashboardEntryPage = React.lazy(() => import('./pages/dashboard/DashboardEntryPage'));
const PlatformDashboardPage = React.lazy(() => import('./pages/dashboard/PlatformDashboardPage'));
const InstituteDashboardPage = React.lazy(() => import('./pages/dashboard/InstituteDashboardPage'));
const BranchDashboardPage = React.lazy(() => import('./pages/dashboard/BranchDashboardPage'));
const DesignSystemShowcasePage = React.lazy(() => import('./pages/DesignSystemShowcasePage'));
const BranchListPage = React.lazy(() => import('./pages/branches/BranchListPage'));
const BranchCreatePage = React.lazy(() => import('./pages/branches/BranchCreatePage'));
const BranchDetailsPage = React.lazy(() => import('./pages/branches/BranchDetailsPage'));
const BranchEditPage = React.lazy(() => import('./pages/branches/BranchEditPage'));
const StudentListPage = React.lazy(() => import('./pages/students/StudentListPage'));
const StudentCreatePage = React.lazy(() => import('./pages/students/StudentCreatePage'));
const StudentDetailsPage = React.lazy(() => import('./pages/students/StudentDetailsPage'));
const StudentEditPage = React.lazy(() => import('./pages/students/StudentEditPage'));
const ParentListPage = React.lazy(() => import('./pages/parents/ParentListPage'));
const ParentCreatePage = React.lazy(() => import('./pages/parents/ParentCreatePage'));
const ParentDetailsPage = React.lazy(() => import('./pages/parents/ParentDetailsPage'));
const ParentEditPage = React.lazy(() => import('./pages/parents/ParentEditPage'));
const ParentChildDetailsPage = React.lazy(() => import('./pages/parents/ParentChildDetailsPage'));
const UserListPage = React.lazy(() => import('./pages/users/UserListPage'));
const TimetablePage = React.lazy(() => import('./pages/timetables/TimetablePage'));
const AttendancePage = React.lazy(() => import('./pages/attendance/AttendancePage'));
const AttendanceAnalyticsPage = React.lazy(() => import('./pages/attendance/AttendanceAnalyticsPage'));
const StudentPerformanceAnalyticsPage = React.lazy(() => import('./pages/analytics/StudentPerformanceAnalyticsPage'));
const BatchAnalyticsPage = React.lazy(() => import('./pages/analytics/BatchAnalyticsPage'));
const AnnouncementsPage = React.lazy(() => import('./pages/announcements/AnnouncementsPage'));
const CommunityPage = React.lazy(() => import('./pages/community/CommunityPage'));
const FilesPage = React.lazy(() => import('./pages/files/FilesPage'));
const StudyMaterialsPage = React.lazy(() => import('./pages/studyMaterials/StudyMaterialsPage'));
const AssignmentsPage = React.lazy(() => import('./pages/assignments/AssignmentsPage'));
const AssessmentsPage = React.lazy(() => import('./pages/assessments/AssessmentsPage'));
const ExamWorkspacePage = React.lazy(() => import('./pages/assessments/ExamWorkspacePage'));
const QuizzesPage = React.lazy(() => import('./pages/quizzes/QuizzesPage'));
const QuizPlayPage = React.lazy(() => import('./pages/quizzes/QuizPlayPage'));
const ResultsPage = React.lazy(() => import('./pages/results/ResultsPage'));
const QuestionBankPage = React.lazy(() => import('./pages/questionBank/QuestionBankPage'));
const FeesPage = React.lazy(() => import('./pages/fees/FeesPage'));
const NotificationsPage = React.lazy(() => import('./pages/notifications/NotificationsPage'));
const LearningDashboardPage = React.lazy(() => import('./pages/learning/LearningDashboardPage'));
const SubjectLibraryPage = React.lazy(() => import('./pages/learning/SubjectLibraryPage'));
const MaterialDetailPage = React.lazy(() => import('./pages/learning/MaterialDetailPage'));
const OfflineLibraryPage = React.lazy(() => import('./pages/learning/OfflineLibraryPage'));
const OfflineFallbackPage = React.lazy(() => import('./pages/learning/OfflineFallbackPage'));
const SupportPage = React.lazy(() => import('./pages/SupportPage'));
const TutorListPage = React.lazy(() => import('./pages/tutors/TutorListPage'));
const TutorCreatePage = React.lazy(() => import('./pages/tutors/TutorCreatePage'));
const TutorDetailsPage = React.lazy(() => import('./pages/tutors/TutorDetailsPage'));
const TutorEditPage = React.lazy(() => import('./pages/tutors/TutorEditPage'));
const CourseListPage = React.lazy(() => import('./pages/courses/CourseListPage'));
const CourseFormPage = React.lazy(() => import('./pages/courses/CourseFormPage'));
const CourseDetailPage = React.lazy(() => import('./pages/courses/CourseDetailPage'));
const SubjectListPage = React.lazy(() => import('./pages/subjects/SubjectListPage'));
const SubjectFormPage = React.lazy(() => import('./pages/subjects/SubjectFormPage'));
const AcademicSessionListPage = React.lazy(() => import('./pages/academicSessions/AcademicSessionListPage'));
const AcademicSessionCreatePage = React.lazy(() => import('./pages/academicSessions/AcademicSessionCreatePage'));
const AcademicSessionDetailsPage = React.lazy(() => import('./pages/academicSessions/AcademicSessionDetailsPage'));
const AcademicSessionEditPage = React.lazy(() => import('./pages/academicSessions/AcademicSessionEditPage'));
const BatchListPage = React.lazy(() => import('./pages/batches/BatchListPage'));
const BatchCreatePage = React.lazy(() => import('./pages/batches/BatchCreatePage'));
const BatchDetailsPage = React.lazy(() => import('./pages/batches/BatchDetailsPage'));
const SubscriptionPage = React.lazy(() => import('./pages/subscription/SubscriptionPage'));
const PlanListPage = React.lazy(() => import('./pages/platform/PlanListPage'));
const PlanEditorPage = React.lazy(() => import('./pages/platform/PlanEditorPage'));
const SubscriptionListPage = React.lazy(() => import('./pages/platform/SubscriptionListPage'));
const InstituteSubscriptionPage = React.lazy(() => import('./pages/platform/InstituteSubscriptionPage'));
const PlatformInstitutePage = React.lazy(() => import('./pages/platform/PlatformInstitutesPage').then((module) => ({ default: module.PlatformInstitutePage })));
const PlatformInstitutesPage = React.lazy(() => import('./pages/platform/PlatformInstitutesPage').then((module) => ({ default: module.PlatformInstitutesPage })));
const PlatformAnalyticsPage = React.lazy(() => import('./pages/platform/PlatformAnalyticsPage'));
const PlatformAuditPage = React.lazy(() => import('./pages/platform/PlatformAuditPage'));
const PlatformConfigurationPage = React.lazy(() => import('./pages/platform/PlatformConfigurationPage'));
const WorkspaceIdentityPage = React.lazy(() => import('./pages/platform/WorkspaceIdentityPage'));

/**
 * ProtectedRoute — redirects to login if not authenticated
 */
const ProtectedRoute = ({ children }) => {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <svg
            className="h-8 w-8 animate-spin text-primary-600"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
          >
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          <p className="text-sm font-medium text-slate-500">Loading DIKSHA...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/auth/login" replace />;
  }

  return children;
};

/**
 * GuestRoute — redirects authenticated users away from auth pages
 */
const GuestRoute = ({ children }) => {
  const { isAuthenticated, loading } = useAuth();

  if (loading) return null;
  if (isAuthenticated) return <Navigate to="/dashboard" replace />;

  return children;
};

/**
 * AppRoutes — defined inside BrowserRouter so hooks work
 */
const AppRoutes = () => (
  <>
    <WorkspaceFavicon />
    <OfflineBanner />
    <RouteLoadBoundary>
    <React.Suspense fallback={<main className="grid min-h-screen place-items-center text-sm text-muted" role="status">Loading page…</main>}>
    <Routes>
      {/* Public Pages */}
      <Route path="/" element={<HomePage />} />
      <Route path="/support" element={<SupportPage />} />
      <Route path="/design-system" element={<DesignSystemShowcasePage />} />
      <Route path="/offline" element={<OfflineFallbackPage />} />

      {/* Guest-only auth routes */}
      <Route
        path="/auth/login"
        element={
          <GuestRoute>
            <LoginPage />
          </GuestRoute>
        }
      />
      <Route
        path="/auth/signup"
        element={
          <GuestRoute>
            <SignupPage />
          </GuestRoute>
        }
      />
      <Route path="/auth/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/auth/reset-password" element={<ResetPasswordPage />} />

      {/* Protected routes */}

      {/* Dashboards. /dashboard is the ENTRY: it asks the server which dashboard applies and navigates there (it never redirects to
          itself, and the dashboards never redirect back, so there is no loop). Each dashboard route needs a session; the server
          independently requires that dashboard's permission, and the platform one is also hidden from other roles by PlatformOnly. */}
      <Route path="/dashboard" element={<ProtectedRoute><DashboardEntryPage /></ProtectedRoute>} />
      <Route path="/platform/dashboard" element={<ProtectedRoute><PlatformOnly><PlatformDashboardPage /></PlatformOnly></ProtectedRoute>} />
      <Route path="/institute/dashboard" element={<ProtectedRoute><InstituteDashboardPage /></ProtectedRoute>} />
      <Route path="/branch/dashboard" element={<ProtectedRoute><BranchDashboardPage /></ProtectedRoute>} />
      <Route
        path="/account/profile"
        element={
          <ProtectedRoute>
            <ProfilePage />
          </ProtectedRoute>
        }
      />

      {/* Branch management (the server authorizes every request; these routes only require a session) */}
      <Route path="/dashboard/branches" element={<ProtectedRoute><BranchListPage /></ProtectedRoute>} />
      <Route path="/dashboard/branches/new" element={<ProtectedRoute><BranchCreatePage /></ProtectedRoute>} />
      <Route path="/dashboard/branches/:branchId" element={<ProtectedRoute><BranchDetailsPage /></ProtectedRoute>} />
      <Route path="/dashboard/branches/:branchId/edit" element={<ProtectedRoute><BranchEditPage /></ProtectedRoute>} />

      {/* Students (Module 09): needs a session; the server authorizes every request (permission, tenant, branch scope, plan). */}
      <Route path="/dashboard/students" element={<ProtectedRoute><StudentListPage /></ProtectedRoute>} />
      <Route path="/dashboard/students/new" element={<ProtectedRoute><StudentCreatePage /></ProtectedRoute>} />
      <Route path="/dashboard/students/:studentId" element={<ProtectedRoute><StudentDetailsPage /></ProtectedRoute>} />
      <Route path="/dashboard/students/:studentId/edit" element={<ProtectedRoute><StudentEditPage /></ProtectedRoute>} />

      {/* Parents & Guardians (Module 10): needs a session; the server authorizes every request */}
      <Route path="/dashboard/parents" element={<ProtectedRoute><ParentListPage /></ProtectedRoute>} />
      <Route path="/dashboard/parents/new" element={<ProtectedRoute><ParentCreatePage /></ProtectedRoute>} />
      <Route path="/dashboard/parents/:parentId" element={<ProtectedRoute><ParentDetailsPage /></ProtectedRoute>} />
      <Route path="/dashboard/parents/:parentId/edit" element={<ProtectedRoute><ParentEditPage /></ProtectedRoute>} />

      {/* Parent Portal child overview (Module 15 Layer 1) */}
      <Route path="/dashboard/children/:studentId" element={<ProtectedRoute><ParentChildDetailsPage /></ProtectedRoute>} />

      {/* Institute User Management (/dashboard/users): needs a session; server enforces INSTITUTE_ADMIN permissions */}
      <Route path="/dashboard/users" element={<ProtectedRoute><UserListPage /></ProtectedRoute>} />

      {/* Timetable Management (Module 16): role-scoped admin CRUD + teacher/student/parent schedules */}
      <Route path="/dashboard/timetables" element={<ProtectedRoute><TimetablePage /></ProtectedRoute>} />

      {/* Attendance Management (Module 17): marking, analytics, calendars, and reporting */}
      <Route path="/dashboard/attendance" element={<ProtectedRoute><AttendancePage /></ProtectedRoute>} />
      <Route path="/dashboard/analytics" element={<ProtectedRoute><AttendanceAnalyticsPage /></ProtectedRoute>} />
      <Route path="/dashboard/student-analytics" element={<ProtectedRoute><StudentPerformanceAnalyticsPage /></ProtectedRoute>} />
      <Route path="/dashboard/batch-analytics" element={<ProtectedRoute><BatchAnalyticsPage /></ProtectedRoute>} />
      <Route path="/dashboard/announcements" element={<ProtectedRoute><AnnouncementsPage /></ProtectedRoute>} />
      {/* Batch Community & Discussion (Module 20) */}
      <Route path="/dashboard/communities" element={<ProtectedRoute><CommunityPage /></ProtectedRoute>} />
      <Route path="/dashboard/communities/:communityId" element={<ProtectedRoute><CommunityPage /></ProtectedRoute>} />

      {/* File Management (Module 21) */}
      <Route path="/dashboard/files" element={<ProtectedRoute><FilesPage /></ProtectedRoute>} />

      {/* Study Material Management (Module 22) */}
      <Route path="/dashboard/material" element={<ProtectedRoute><StudyMaterialsPage /></ProtectedRoute>} />
      <Route path="/dashboard/assignments" element={<ProtectedRoute><AssignmentsPage /></ProtectedRoute>} />
      <Route path="/dashboard/assessments" element={<ProtectedRoute><AssessmentsPage /></ProtectedRoute>} />
      <Route path="/dashboard/assessments/:assessmentId/attempt" element={<ProtectedRoute><ExamWorkspacePage /></ProtectedRoute>} />
      <Route path="/dashboard/quizzes" element={<ProtectedRoute><QuizzesPage /></ProtectedRoute>} />
      <Route path="/dashboard/quizzes/:quizId/play" element={<ProtectedRoute><QuizPlayPage /></ProtectedRoute>} />
      <Route path="/dashboard/results" element={<ProtectedRoute><ResultsPage /></ProtectedRoute>} />
      <Route path="/dashboard/question-bank" element={<ProtectedRoute><QuestionBankPage /></ProtectedRoute>} />
      <Route path="/dashboard/fees" element={<ProtectedRoute><FeesPage /></ProtectedRoute>} />
      <Route path="/dashboard/notifications" element={<ProtectedRoute><NotificationsPage /></ProtectedRoute>} />

      {/* Student PWA Learning Hub (Module 23) */}
      <Route path="/dashboard/learn" element={<ProtectedRoute><LearningDashboardPage /></ProtectedRoute>} />
      <Route path="/dashboard/learn/subjects" element={<ProtectedRoute><SubjectLibraryPage /></ProtectedRoute>} />
      <Route path="/dashboard/learn/subjects/:subjectId" element={<ProtectedRoute><SubjectLibraryPage /></ProtectedRoute>} />
      <Route path="/dashboard/learn/materials/:materialId" element={<ProtectedRoute><MaterialDetailPage /></ProtectedRoute>} />
      <Route path="/dashboard/learn/offline" element={<ProtectedRoute><OfflineLibraryPage /></ProtectedRoute>} />

      {/* Tutor management (Module 11): needs a session; the server authorizes every request */}
      <Route path="/dashboard/teachers" element={<ProtectedRoute><TutorListPage /></ProtectedRoute>} />
      <Route path="/dashboard/teachers/new" element={<ProtectedRoute><TutorCreatePage /></ProtectedRoute>} />
      <Route path="/dashboard/teachers/:tutorId" element={<ProtectedRoute><TutorDetailsPage /></ProtectedRoute>} />
      <Route path="/dashboard/teachers/:tutorId/edit" element={<ProtectedRoute><TutorEditPage /></ProtectedRoute>} />

      {/* Course & Subject catalog (Module 13): needs a session; the server authorizes every request. */}
      <Route path="/dashboard/courses" element={<ProtectedRoute><CourseListPage /></ProtectedRoute>} />
      <Route path="/dashboard/courses/new" element={<ProtectedRoute><CourseFormPage /></ProtectedRoute>} />
      <Route path="/dashboard/courses/:courseId" element={<ProtectedRoute><CourseDetailPage /></ProtectedRoute>} />
      <Route path="/dashboard/courses/:courseId/edit" element={<ProtectedRoute><CourseFormPage /></ProtectedRoute>} />
      <Route path="/dashboard/subjects" element={<ProtectedRoute><SubjectListPage /></ProtectedRoute>} />
      <Route path="/dashboard/subjects/new" element={<ProtectedRoute><SubjectFormPage /></ProtectedRoute>} />
      <Route path="/dashboard/subjects/:subjectId/edit" element={<ProtectedRoute><SubjectFormPage /></ProtectedRoute>} />

      {/* Academic Sessions (Module 14): needs a session; the server authorizes every request. */}
      <Route path="/dashboard/academic-sessions" element={<ProtectedRoute><AcademicSessionListPage /></ProtectedRoute>} />
      <Route path="/dashboard/academic-sessions/new" element={<ProtectedRoute><AcademicSessionCreatePage /></ProtectedRoute>} />
      <Route path="/dashboard/academic-sessions/:sessionId" element={<ProtectedRoute><AcademicSessionDetailsPage /></ProtectedRoute>} />
      <Route path="/dashboard/academic-sessions/:sessionId/edit" element={<ProtectedRoute><AcademicSessionEditPage /></ProtectedRoute>} />

      {/* Batch management (Module 12): needs a session; the server authorizes every request */}
      <Route path="/dashboard/batches" element={<ProtectedRoute><BatchListPage /></ProtectedRoute>} />
      <Route path="/dashboard/batches/new" element={<ProtectedRoute><BatchCreatePage /></ProtectedRoute>} />
      <Route path="/dashboard/batches/:batchId" element={<ProtectedRoute><BatchDetailsPage /></ProtectedRoute>} />

      {/* Subscription (institute): needs a session; the server authorizes every request. */}
      <Route path="/dashboard/subscription" element={<ProtectedRoute><SubscriptionPage /></ProtectedRoute>} />
      <Route path="/dashboard/branding" element={<ProtectedRoute><WorkspaceIdentityPage /></ProtectedRoute>} />

      {/* Platform administration: a session AND the platform role. The role check here only hides screens that are not for
          the caller — the server refuses every platform action to everyone else regardless. */}
      <Route path="/platform/plans" element={<ProtectedRoute><PlatformOnly><PlanListPage /></PlatformOnly></ProtectedRoute>} />
      <Route path="/platform/plans/new" element={<ProtectedRoute><PlatformOnly><PlanEditorPage /></PlatformOnly></ProtectedRoute>} />
      <Route path="/platform/plans/:planId" element={<ProtectedRoute><PlatformOnly><PlanEditorPage /></PlatformOnly></ProtectedRoute>} />
      <Route path="/platform/subscriptions" element={<ProtectedRoute><PlatformOnly><SubscriptionListPage /></PlatformOnly></ProtectedRoute>} />
      <Route path="/platform/subscriptions/:instituteId" element={<ProtectedRoute><PlatformOnly><InstituteSubscriptionPage /></PlatformOnly></ProtectedRoute>} />
      <Route path="/platform/institutes" element={<ProtectedRoute><PlatformOnly><PlatformInstitutesPage /></PlatformOnly></ProtectedRoute>} />
      <Route path="/platform/institutes/:instituteId" element={<ProtectedRoute><PlatformOnly><PlatformInstitutePage /></PlatformOnly></ProtectedRoute>} />
      <Route path="/platform/analytics" element={<ProtectedRoute><PlatformOnly><PlatformAnalyticsPage /></PlatformOnly></ProtectedRoute>} />
      <Route path="/platform/audit" element={<ProtectedRoute><PlatformOnly><PlatformAuditPage /></PlatformOnly></ProtectedRoute>} />
      <Route path="/platform/configuration" element={<ProtectedRoute><PlatformOnly><PlatformConfigurationPage /></PlatformOnly></ProtectedRoute>} />

      {/* Catch-all — 404 redirect to home */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </React.Suspense>
    </RouteLoadBoundary>
    <PwaInstallPrompt />
    <UpdateAvailablePrompt />
  </>
);

const App = () => (
  <QueryClientProvider client={queryClient}>
    <BrowserRouter>
      <AuthProvider>
        <BranchProvider>
          <SubscriptionProvider>
            <ToastProvider>
              <AppRoutes />
            </ToastProvider>
          </SubscriptionProvider>
        </BranchProvider>
      </AuthProvider>
    </BrowserRouter>
  </QueryClientProvider>
);

export default App;
