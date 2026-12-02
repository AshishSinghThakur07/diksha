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
import { PwaInstallPrompt } from './components/feedback/PwaInstallPrompt';
import { UpdateAvailablePrompt } from './components/feedback/UpdateAvailablePrompt';

// Pages
import HomePage from './pages/HomePage';
import LoginPage from './pages/LoginPage';
import SignupPage from './pages/SignupPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import ProfilePage from './pages/ProfilePage';
import DashboardEntryPage from './pages/dashboard/DashboardEntryPage';
import PlatformDashboardPage from './pages/dashboard/PlatformDashboardPage';
import InstituteDashboardPage from './pages/dashboard/InstituteDashboardPage';
import BranchDashboardPage from './pages/dashboard/BranchDashboardPage';
import DesignSystemShowcasePage from './pages/DesignSystemShowcasePage';
import BranchListPage from './pages/branches/BranchListPage';
import BranchCreatePage from './pages/branches/BranchCreatePage';
import BranchDetailsPage from './pages/branches/BranchDetailsPage';
import BranchEditPage from './pages/branches/BranchEditPage';
import StudentListPage from './pages/students/StudentListPage';
import StudentCreatePage from './pages/students/StudentCreatePage';
import StudentDetailsPage from './pages/students/StudentDetailsPage';
import StudentEditPage from './pages/students/StudentEditPage';
import ParentListPage from './pages/parents/ParentListPage';
import ParentCreatePage from './pages/parents/ParentCreatePage';
import ParentDetailsPage from './pages/parents/ParentDetailsPage';
import ParentEditPage from './pages/parents/ParentEditPage';
import ParentChildDetailsPage from './pages/parents/ParentChildDetailsPage';
import UserListPage from './pages/users/UserListPage';
import TimetablePage from './pages/timetables/TimetablePage';
import AttendancePage from './pages/attendance/AttendancePage';
import AttendanceAnalyticsPage from './pages/attendance/AttendanceAnalyticsPage';
import StudentPerformanceAnalyticsPage from './pages/analytics/StudentPerformanceAnalyticsPage';
import BatchAnalyticsPage from './pages/analytics/BatchAnalyticsPage';
import AnnouncementsPage from './pages/announcements/AnnouncementsPage';
import CommunityPage from './pages/community/CommunityPage';
import FilesPage from './pages/files/FilesPage';
import StudyMaterialsPage from './pages/studyMaterials/StudyMaterialsPage';
import AssignmentsPage from './pages/assignments/AssignmentsPage';
import AssessmentsPage from './pages/assessments/AssessmentsPage';
import ExamWorkspacePage from './pages/assessments/ExamWorkspacePage';
import QuizzesPage from './pages/quizzes/QuizzesPage';
import QuizPlayPage from './pages/quizzes/QuizPlayPage';
import ResultsPage from './pages/results/ResultsPage';
import QuestionBankPage from './pages/questionBank/QuestionBankPage';
import FeesPage from './pages/fees/FeesPage';
import NotificationsPage from './pages/notifications/NotificationsPage';
import LearningDashboardPage from './pages/learning/LearningDashboardPage';
import SubjectLibraryPage from './pages/learning/SubjectLibraryPage';
import MaterialDetailPage from './pages/learning/MaterialDetailPage';
import OfflineLibraryPage from './pages/learning/OfflineLibraryPage';
import OfflineFallbackPage from './pages/learning/OfflineFallbackPage';
import TutorListPage from './pages/tutors/TutorListPage';
import TutorCreatePage from './pages/tutors/TutorCreatePage';
import TutorDetailsPage from './pages/tutors/TutorDetailsPage';
import TutorEditPage from './pages/tutors/TutorEditPage';
import CourseListPage from './pages/courses/CourseListPage';
import CourseFormPage from './pages/courses/CourseFormPage';
import CourseDetailPage from './pages/courses/CourseDetailPage';
import SubjectListPage from './pages/subjects/SubjectListPage';
import SubjectFormPage from './pages/subjects/SubjectFormPage';
import AcademicSessionListPage from './pages/academicSessions/AcademicSessionListPage';
import AcademicSessionCreatePage from './pages/academicSessions/AcademicSessionCreatePage';
import AcademicSessionDetailsPage from './pages/academicSessions/AcademicSessionDetailsPage';
import AcademicSessionEditPage from './pages/academicSessions/AcademicSessionEditPage';
import BatchListPage from './pages/batches/BatchListPage';
import BatchCreatePage from './pages/batches/BatchCreatePage';
import BatchDetailsPage from './pages/batches/BatchDetailsPage';
import SubscriptionPage from './pages/subscription/SubscriptionPage';
import PlanListPage from './pages/platform/PlanListPage';
import PlanEditorPage from './pages/platform/PlanEditorPage';
import SubscriptionListPage from './pages/platform/SubscriptionListPage';
import InstituteSubscriptionPage from './pages/platform/InstituteSubscriptionPage';
import { PlatformInstitutePage, PlatformInstitutesPage } from './pages/platform/PlatformInstitutesPage';
import PlatformAnalyticsPage from './pages/platform/PlatformAnalyticsPage';
import PlatformAuditPage from './pages/platform/PlatformAuditPage';
import PlatformConfigurationPage from './pages/platform/PlatformConfigurationPage';
import { WorkspaceFavicon } from './components/ui/WorkspaceFavicon';
import WorkspaceIdentityPage from './pages/platform/WorkspaceIdentityPage';
import { PlatformOnly } from './components/layout/PlatformOnly';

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
    <Routes>
      {/* Public Pages */}
      <Route path="/" element={<HomePage />} />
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
