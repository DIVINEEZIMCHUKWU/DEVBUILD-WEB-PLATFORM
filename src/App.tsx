/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './client/AuthContext';
import { LoadingSkeleton } from './components/ui';
import {
  AboutPage,
  LandingPage,
  PolicyPage,
  PublicShowcaseDetailPage,
  PublicShowcasePage,
} from './pages/PublicPages';
import { OAuthCallbackPage, ResetPasswordPage, SignInPage } from './pages/AuthPages';
import {
  OnboardingAcademicPage,
  OnboardingCollaborationPage,
  OnboardingCompletePage,
  OnboardingPersonalPage,
  OnboardingRouter,
  OnboardingSkillsPage,
} from './pages/OnboardingPages';
import { DashboardPage } from './pages/DashboardPage';
import {
  DeveloperDiscoveryPage,
  DeveloperProfilePage,
  NotificationsPage,
  OwnProfilePage,
  SettingsPage,
} from './pages/DeveloperPages';
import {
  CreateProjectPage,
  ExploreProjectsPage,
  ProjectDetailPage,
  TeamsPage,
} from './pages/ProjectPages';
import { WorkspacePage } from './pages/WorkspacePage';
import { MessagingPage } from './pages/MessagingPage';
import {
  CodeReviewsPage,
  CreateDiscussionPage,
  DiscussionDetailPage,
  DiscussionsListPage,
  MemberShowcasePage,
} from './pages/CommunityPages';
import {
  AdminAnalyticsPage,
  AdminAuditLogsPage,
  AdminDiscussionsPage,
  AdminInstitutionsPage,
  AdminModerationConsole,
  AdminOverviewPage,
  AdminProgrammesPage,
  AdminProjectsPage,
  AdminRolesPage,
  AdminSettingsPage,
  AdminShowcasePage,
  AdminSkillsPage,
  AdminUserDetailPage,
  AdminUsersPage,
  SuperAdminEntryPage,
  SuperAdminMfaGate,
} from './pages/AdminPages';
import { AdminKnowledgePage } from './pages/AdminKnowledgePage';

function FullPageLoader() {
  return (
    <div className="min-h-screen bg-[#F5F7FA] flex items-center justify-center p-6">
      <div className="max-w-md w-full">
        <LoadingSkeleton rows={2} />
      </div>
    </div>
  );
}

function AccountRestrictedView({ state }: { state: 'suspended' | 'deactivated' }) {
  const { signOut } = useAuth();
  return (
    <div className="min-h-screen bg-[#F5F7FA] flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white border border-[#E5E7EB] rounded-2xl p-8 text-center space-y-4">
        <h1 className="text-xl font-bold text-[#111318]">
          {state === 'suspended' ? 'Account Suspended' : 'Account Deactivated'}
        </h1>
        <p className="text-sm text-[#697386]">
          {state === 'suspended'
            ? 'Your DevBuild account has been suspended for violating community guidelines. Protected community features are disabled.'
            : 'Your DevBuild account is currently deactivated. Contact platform administrators if you wish to restore access.'}
        </p>
        <button
          type="button"
          onClick={() => void signOut()}
          className="px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg"
        >
          Sign Out
        </button>
      </div>
    </div>
  );
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <FullPageLoader />;
  if (!user) return <Navigate to="/auth/sign-in" replace />;
  if (user.accountState === 'suspended' || user.accountState === 'deactivated') {
    return <AccountRestrictedView state={user.accountState} />;
  }
  return <>{children}</>;
}

function RequireActiveMember({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <FullPageLoader />;
  if (!user) return <Navigate to="/auth/sign-in" replace />;
  if (user.accountState === 'suspended' || user.accountState === 'deactivated') {
    return <AccountRestrictedView state={user.accountState} />;
  }
  if (user.accountState !== 'active') {
    return <Navigate to="/onboarding" replace />;
  }
  return <>{children}</>;
}

function RequireStaff({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <FullPageLoader />;
  if (!user) return <Navigate to="/auth/sign-in" replace />;
  if (user.accountState === 'suspended' || user.accountState === 'deactivated') {
    return <AccountRestrictedView state={user.accountState} />;
  }
  if (user.accountState !== 'active') {
    return <Navigate to="/onboarding" replace />;
  }
  if (!['moderator', 'admin', 'super_admin'].includes(user.role)) {
    return <Navigate to="/app/dashboard" replace />;
  }
  if (user.role === 'super_admin') {
    return <SuperAdminMfaGate>{children}</SuperAdminMfaGate>;
  }
  return <>{children}</>;
}

function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <FullPageLoader />;
  if (!user) return <Navigate to="/auth/sign-in" replace />;
  if (user.accountState === 'suspended' || user.accountState === 'deactivated') {
    return <AccountRestrictedView state={user.accountState} />;
  }
  if (user.accountState !== 'active') return <Navigate to="/onboarding" replace />;
  if (!['admin', 'super_admin'].includes(user.role)) return <Navigate to="/admin" replace />;
  if (user.role === 'super_admin') {
    return <SuperAdminMfaGate>{children}</SuperAdminMfaGate>;
  }
  return <>{children}</>;
}

/**
 * If Supabase ever falls back to redirecting an OAuth code or error to `/`
 * instead of `/auth/callback`, forward it cleanly to the callback handler.
 */
function OAuthRedirectBridge() {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (location.pathname !== '/') return;
    const searchParams = new URLSearchParams(location.search);
    const hasOAuthParam =
      searchParams.has('code') ||
      searchParams.has('error') ||
      searchParams.has('error_description') ||
      location.hash.includes('access_token=') ||
      location.hash.includes('error=');

    if (hasOAuthParam) {
      navigate(`/auth/callback${location.search}${location.hash}`, { replace: true });
    }
  }, [location, navigate]);

  return null;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <OAuthRedirectBridge />
        <Routes>
          {/* Public Routes */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/showcase" element={<PublicShowcasePage />} />
          <Route path="/showcase/:slug" element={<PublicShowcaseDetailPage />} />
          <Route path="/terms" element={<PolicyPage type="terms" />} />
          <Route path="/privacy" element={<PolicyPage type="privacy" />} />
          <Route path="/community-guidelines" element={<PolicyPage type="guidelines" />} />
          <Route path="/auth/sign-in" element={<SignInPage />} />
          <Route path="/auth/callback" element={<OAuthCallbackPage />} />
          <Route path="/auth/reset-password" element={<ResetPasswordPage />} />

          {/* Mandatory Onboarding Routes */}
          <Route
            path="/onboarding"
            element={
              <RequireAuth>
                <OnboardingRouter />
              </RequireAuth>
            }
          />
          <Route
            path="/onboarding/personal"
            element={
              <RequireAuth>
                <OnboardingPersonalPage />
              </RequireAuth>
            }
          />
          <Route
            path="/onboarding/academic"
            element={
              <RequireAuth>
                <OnboardingAcademicPage />
              </RequireAuth>
            }
          />
          <Route
            path="/onboarding/skills"
            element={
              <RequireAuth>
                <OnboardingSkillsPage />
              </RequireAuth>
            }
          />
          <Route
            path="/onboarding/collaboration"
            element={
              <RequireAuth>
                <OnboardingCollaborationPage />
              </RequireAuth>
            }
          />
          <Route
            path="/onboarding/complete"
            element={
              <RequireAuth>
                <OnboardingCompletePage />
              </RequireAuth>
            }
          />

          {/* Member Application Routes */}
          <Route
            path="/app/dashboard"
            element={
              <RequireActiveMember>
                <DashboardPage />
              </RequireActiveMember>
            }
          />
          <Route
            path="/app/projects"
            element={
              <RequireActiveMember>
                <ExploreProjectsPage />
              </RequireActiveMember>
            }
          />
          <Route
            path="/app/projects/create"
            element={
              <RequireActiveMember>
                <CreateProjectPage />
              </RequireActiveMember>
            }
          />
          <Route
            path="/app/projects/:slug"
            element={
              <RequireActiveMember>
                <ProjectDetailPage />
              </RequireActiveMember>
            }
          />
          <Route
            path="/app/projects/:slug/workspace"
            element={
              <RequireActiveMember>
                <WorkspacePage />
              </RequireActiveMember>
            }
          />
          <Route
            path="/app/developers"
            element={
              <RequireActiveMember>
                <DeveloperDiscoveryPage />
              </RequireActiveMember>
            }
          />
          <Route
            path="/app/developers/:username"
            element={
              <RequireActiveMember>
                <DeveloperProfilePage />
              </RequireActiveMember>
            }
          />
          <Route
            path="/app/teams"
            element={
              <RequireActiveMember>
                <TeamsPage />
              </RequireActiveMember>
            }
          />
          <Route
            path="/app/messages"
            element={
              <RequireActiveMember>
                <MessagingPage />
              </RequireActiveMember>
            }
          />
          <Route
            path="/app/messages/:conversationId"
            element={
              <RequireActiveMember>
                <MessagingPage />
              </RequireActiveMember>
            }
          />
          <Route
            path="/app/discussions"
            element={
              <RequireActiveMember>
                <DiscussionsListPage />
              </RequireActiveMember>
            }
          />
          <Route
            path="/app/discussions/create"
            element={
              <RequireActiveMember>
                <CreateDiscussionPage />
              </RequireActiveMember>
            }
          />
          <Route
            path="/app/discussions/:id"
            element={
              <RequireActiveMember>
                <DiscussionDetailPage />
              </RequireActiveMember>
            }
          />
          <Route
            path="/app/code-reviews"
            element={
              <RequireActiveMember>
                <CodeReviewsPage />
              </RequireActiveMember>
            }
          />
          <Route
            path="/app/showcase"
            element={
              <RequireActiveMember>
                <MemberShowcasePage />
              </RequireActiveMember>
            }
          />
          <Route
            path="/app/notifications"
            element={
              <RequireActiveMember>
                <NotificationsPage />
              </RequireActiveMember>
            }
          />
          <Route
            path="/app/profile"
            element={
              <RequireActiveMember>
                <OwnProfilePage />
              </RequireActiveMember>
            }
          />
          <Route
            path="/app/settings"
            element={
              <RequireActiveMember>
                <SettingsPage />
              </RequireActiveMember>
            }
          />

          {/* Administrative Application Routes */}
          <Route
            path="/admin/super"
            element={<SuperAdminEntryPage />}
          />
          <Route
            path="/admin"
            element={
              <RequireStaff>
                <AdminOverviewPage />
              </RequireStaff>
            }
          />
          <Route
            path="/admin/users"
            element={
              <RequireStaff>
                <AdminUsersPage />
              </RequireStaff>
            }
          />
          <Route
            path="/admin/users/:id"
            element={
              <RequireStaff>
                <AdminUserDetailPage />
              </RequireStaff>
            }
          />
          <Route
            path="/admin/projects"
            element={
              <RequireStaff>
                <AdminProjectsPage />
              </RequireStaff>
            }
          />
          <Route
            path="/admin/discussions"
            element={
              <RequireStaff>
                <AdminDiscussionsPage />
              </RequireStaff>
            }
          />
          <Route
            path="/admin/moderation"
            element={
              <RequireStaff>
                <AdminModerationConsole mode="moderation" />
              </RequireStaff>
            }
          />
          <Route
            path="/admin/reports"
            element={
              <RequireStaff>
                <AdminModerationConsole mode="reports" />
              </RequireStaff>
            }
          />
          <Route
            path="/admin/skills"
            element={
              <RequireStaff>
                <AdminSkillsPage />
              </RequireStaff>
            }
          />
          <Route
            path="/admin/institutions"
            element={
              <RequireStaff>
                <AdminInstitutionsPage />
              </RequireStaff>
            }
          />
          <Route
            path="/admin/programmes"
            element={
              <RequireStaff>
                <AdminProgrammesPage />
              </RequireStaff>
            }
          />
          <Route
            path="/admin/showcase"
            element={
              <RequireAdmin>
                <AdminShowcasePage />
              </RequireAdmin>
            }
          />
          <Route
            path="/admin/analytics"
            element={
              <RequireStaff>
                <AdminAnalyticsPage />
              </RequireStaff>
            }
          />
          <Route
            path="/admin/roles"
            element={
              <RequireAdmin>
                <AdminRolesPage />
              </RequireAdmin>
            }
          />
          <Route
            path="/admin/audit-logs"
            element={
              <RequireAdmin>
                <AdminAuditLogsPage />
              </RequireAdmin>
            }
          />
          <Route
            path="/admin/knowledge"
            element={
              <RequireStaff>
                <AdminKnowledgePage />
              </RequireStaff>
            }
          />
          <Route
            path="/admin/settings"
            element={
              <RequireAdmin>
                <AdminSettingsPage />
              </RequireAdmin>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
