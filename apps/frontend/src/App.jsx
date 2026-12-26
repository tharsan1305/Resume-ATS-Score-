import { useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import AdminRoute from "./components/AdminRoute.jsx";
import ProtectedRoute from "./components/ProtectedRoute.jsx";
import { useAuth } from "./context/AuthContext.jsx";
import LandingPage from "./pages/LandingPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import SignupPage from "./pages/SignupPage.jsx";
import ForgotPasswordPage from "./pages/ForgotPasswordPage.jsx";
import ResetPasswordPage from "./pages/ResetPasswordPage.jsx";
import DashboardPage from "./pages/DashboardPage.jsx";
import CheckPage from "./pages/CheckPage.jsx";
import BuilderPage from "./pages/BuilderPage.jsx";
import AiCoachPage from "./pages/AiCoachPage.jsx";
import JobTrackerPage from "./pages/JobTrackerPage.jsx";
import MockInterviewPage from "./pages/MockInterviewPage.jsx";
import SkillGapPage from "./pages/SkillGapPage.jsx";
import CareerRoadmapPage from "./pages/CareerRoadmapPage.jsx";
import AnalyticsPage from "./pages/AnalyticsPage.jsx";
import PromptsPage from "./pages/PromptsPage.jsx";
import ProfilePage from "./pages/ProfilePage.jsx";
import ResultPage from "./pages/ResultPage.jsx";
import AdminPage from "./pages/AdminPage.jsx";
import PrivacyPage from "./pages/PrivacyPage.jsx";
import NotFoundPage from "./pages/NotFoundPage.jsx";

function useDocumentTitle() {
  const { pathname } = useLocation();

  useEffect(() => {
    let title = "ATS Resume Checker";
    if (pathname === "/login") title = "Log In — ATS Resume Checker";
    else if (pathname === "/signup") title = "Sign Up — ATS Resume Checker";
    else if (pathname === "/forgot-password") title = "Forgot Password — ATS Resume Checker";
    else if (pathname === "/reset-password") title = "Reset Password — ATS Resume Checker";
    else if (pathname === "/dashboard") title = "Dashboard — ATS Resume Checker";
    else if (pathname === "/check") title = "Resume Checker — ATS Resume Checker";
    else if (pathname === "/builder") title = "AI Resume Builder — ATS Resume Checker";
    else if (pathname === "/coach") title = "AI Resume Coach — ATS Resume Checker";
    else if (pathname === "/jobs") title = "Job Tracker — ATS Resume Checker";
    else if (pathname === "/interview") title = "Mock Interview — ATS Resume Checker";
    else if (pathname === "/skill-gap") title = "Skill Gap Analyzer — ATS Resume Checker";
    else if (pathname === "/roadmap") title = "Career Roadmap — ATS Resume Checker";
    else if (pathname === "/analytics") title = "Analytics — ATS Resume Checker";
    else if (pathname === "/prompts") title = "Prompt Library — ATS Resume Checker";
    else if (pathname === "/profile") title = "Profile — ATS Resume Checker";
    else if (pathname === "/result" || pathname.startsWith("/result/")) {
      title = "Score Result — ATS Resume Checker";
    } else if (pathname === "/admin") title = "Admin — ATS Resume Checker";
    else if (pathname === "/privacy") title = "Privacy Policy — ATS Resume Checker";
    else if (pathname !== "/") title = "Page Not Found — ATS Resume Checker";

    document.title = title;
  }, [pathname]);
}

function PublicOnlyRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <main className="loading-screen">
        <div className="card loading-card">
          <div className="spinner" aria-hidden="true" />
          <p className="subtitle">Checking session...</p>
        </div>
      </main>
    );
  }
  if (user) {
    return <Navigate to={user.role === "admin" ? "/admin" : "/dashboard"} replace />;
  }
  return children;
}

export default function App() {
  useDocumentTitle();

  return (
    <Routes>
      <Route
        path="/"
        element={
          <PublicOnlyRoute>
            <LandingPage />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/login"
        element={
          <PublicOnlyRoute>
            <LoginPage />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/signup"
        element={
          <PublicOnlyRoute>
            <SignupPage />
          </PublicOnlyRoute>
        }
      />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <DashboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/check"
        element={
          <ProtectedRoute>
            <CheckPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/builder"
        element={
          <ProtectedRoute>
            <BuilderPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/coach"
        element={
          <ProtectedRoute>
            <AiCoachPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/jobs"
        element={
          <ProtectedRoute>
            <JobTrackerPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/interview"
        element={
          <ProtectedRoute>
            <MockInterviewPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/skill-gap"
        element={
          <ProtectedRoute>
            <SkillGapPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/roadmap"
        element={
          <ProtectedRoute>
            <CareerRoadmapPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/analytics"
        element={
          <ProtectedRoute>
            <AnalyticsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/prompts"
        element={
          <ProtectedRoute>
            <PromptsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/profile"
        element={
          <ProtectedRoute>
            <ProfilePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/result"
        element={
          <ProtectedRoute>
            <ResultPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/result/:id"
        element={
          <ProtectedRoute>
            <ResultPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin"
        element={
          <AdminRoute>
            <AdminPage />
          </AdminRoute>
        }
      />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
