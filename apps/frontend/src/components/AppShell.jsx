import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { apiRequest } from "../lib/api.js";
import { IconLogo } from "./Icons.jsx";
import MobileSidebarDrawer from "./MobileSidebarDrawer.jsx";
import ServerStatus from "./ServerStatus.jsx";
import Sidebar from "./Sidebar.jsx";
import SidebarToggle from "./SidebarToggle.jsx";

const COLLAPSE_KEY = "ats_sidebar_collapsed";
const THEME_KEY = "ats_theme";

function readInitialCollapsed() {
  try {
    return window.localStorage.getItem(COLLAPSE_KEY) === "true";
  } catch {
    return false;
  }
}

function readInitialTheme() {
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    return saved === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export default function AppShell({ children }) {
  const { user, token, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [collapsed, setCollapsed] = useState(readInitialCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [theme, setTheme] = useState(readInitialTheme);
  const [recentChecks, setRecentChecks] = useState([]);
  const [aiStatus, setAiStatus] = useState(null);

  // Persist desktop collapse preference.
  useEffect(() => {
    try {
      window.localStorage.setItem(COLLAPSE_KEY, String(collapsed));
    } catch {
      // Ignore storage errors
    }
  }, [collapsed]);

  // Apply & persist light/dark theme.
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  // Close mobile drawer whenever route changes.
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  // Ctrl+B / Cmd+B shortcut to collapse or expand sidebar.
  useEffect(() => {
    const handleKey = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "b") {
        event.preventDefault();
        setCollapsed((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  // Load real recent checks & AI status (refreshed when route changes after new checks).
  useEffect(() => {
    if (!token) return;
    let active = true;
    Promise.all([
      apiRequest("/api/analyses", { token }).catch(() => null),
      apiRequest("/api/ai/status", { token }).catch(() => null),
    ]).then(([analysesRes, aiRes]) => {
      if (!active) return;
      if (analysesRes?.ok && Array.isArray(analysesRes.data?.checks)) {
        setRecentChecks(analysesRes.data.checks.slice(0, 5));
      }
      if (aiRes?.ok && aiRes.data) {
        setAiStatus(aiRes.data);
      }
    });
    return () => {
      active = false;
    };
  }, [token, location.pathname]);

  const toggleDesktopSidebar = useCallback(() => {
    setCollapsed((prev) => !prev);
  }, []);

  const toggleMobileDrawer = useCallback(() => {
    setMobileOpen((prev) => !prev);
  }, []);

  const closeMobileDrawer = useCallback(() => {
    setMobileOpen(false);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  }, []);

  const handleLogout = useCallback(async () => {
    setMobileOpen(false);
    await signOut();
    navigate("/login", { replace: true });
  }, [signOut, navigate]);

  const isAdmin = user?.role === "admin";

  return (
    <div className={`app-shell${collapsed ? " sidebar-is-collapsed" : ""}`}>
      <Sidebar
        collapsed={collapsed}
        onToggle={toggleDesktopSidebar}
        userEmail={user?.email}
        isAdmin={isAdmin}
        recentChecks={recentChecks}
        aiStatus={aiStatus}
        theme={theme}
        onToggleTheme={toggleTheme}
        onLogout={handleLogout}
      />

      <MobileSidebarDrawer
        open={mobileOpen}
        userEmail={user?.email}
        isAdmin={isAdmin}
        recentChecks={recentChecks}
        aiStatus={aiStatus}
        theme={theme}
        onToggleTheme={toggleTheme}
        onClose={closeMobileDrawer}
        onLogout={handleLogout}
      />

      <div className="app-content-area">
        <header className="app-topbar mobile-only-bar">
          <div className="app-topbar-left">
            <SidebarToggle
              isOpen={mobileOpen}
              onClick={toggleMobileDrawer}
              variant="mobile"
              controlsId="mobile-sidebar-drawer"
            />
            <Link to="/dashboard" className="brand-link topbar-brand">
              <span className="brand-icon brand-icon-sm">
                <IconLogo size={17} />
              </span>
              <span>ATS Checker</span>
            </Link>
          </div>
          <div className="app-topbar-right">
            <ServerStatus />
          </div>
        </header>

        <main className="app-main">{children}</main>
      </div>
    </div>
  );
}
