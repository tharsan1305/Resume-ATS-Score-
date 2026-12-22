import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import {
  IconClose,
  IconDashboard,
  IconLogo,
  IconLogout,
  IconMenu,
  IconPlus,
  IconSpark,
  IconUser,
} from "./Icons.jsx";
import ServerStatus from "./ServerStatus.jsx";

export default function AppShell({ children }) {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLogout = async () => {
    setMenuOpen(false);
    await signOut();
    navigate("/login", { replace: true });
  };

  return (
    <div className="app-shell">
      {/* Mobile top bar */}
      <header className="mobile-topbar">
        <Link to="/dashboard" className="brand-link">
          <span className="brand-icon">
            <IconLogo size={20} />
          </span>
          <span>ATS Checker</span>
        </Link>
        <div className="mobile-topbar-right">
          <ServerStatus />
          <button
            type="button"
            className="icon-btn"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
          >
            {menuOpen ? <IconClose /> : <IconMenu />}
          </button>
        </div>
      </header>

      {/* Mobile backdrop */}
      {menuOpen && (
        <div className="sidebar-backdrop" aria-hidden="true" onClick={() => setMenuOpen(false)} />
      )}

      {/* Sidebar */}
      <aside className={`sidebar${menuOpen ? " open" : ""}`} aria-label="Main navigation">
        <div className="sidebar-brand">
          <Link to="/dashboard" className="brand-link" onClick={() => setMenuOpen(false)}>
            <span className="brand-icon">
              <IconLogo size={22} />
            </span>
            <span>ATS Checker</span>
          </Link>
        </div>

        <nav className="sidebar-nav">
          <NavLink
            to="/dashboard"
            className={({ isActive }) => `sidebar-link${isActive ? " active" : ""}`}
            onClick={() => setMenuOpen(false)}
          >
            <IconDashboard />
            <span>Dashboard</span>
          </NavLink>
          <NavLink
            to="/check"
            className={({ isActive }) => `sidebar-link${isActive ? " active" : ""}`}
            onClick={() => setMenuOpen(false)}
          >
            <IconPlus />
            <span>New Check</span>
          </NavLink>
          <NavLink
            to="/coach"
            className={({ isActive }) => `sidebar-link${isActive ? " active" : ""}`}
            onClick={() => setMenuOpen(false)}
          >
            <IconSpark />
            <span>AI Resume Coach</span>
          </NavLink>
          <NavLink
            to="/prompts"
            className={({ isActive }) => `sidebar-link${isActive ? " active" : ""}`}
            onClick={() => setMenuOpen(false)}
          >
            <IconSpark />
            <span>Prompts</span>
          </NavLink>
          <NavLink
            to="/profile"
            className={({ isActive }) => `sidebar-link${isActive ? " active" : ""}`}
            onClick={() => setMenuOpen(false)}
          >
            <IconUser />
            <span>Profile</span>
          </NavLink>
          {user?.role === "admin" && (
            <NavLink
              to="/admin"
              className={({ isActive }) => `sidebar-link${isActive ? " active" : ""}`}
              onClick={() => setMenuOpen(false)}
            >
              <IconDashboard />
              <span>Admin</span>
            </NavLink>
          )}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-status">
            <ServerStatus />
          </div>
          {user?.email && <div className="sidebar-user" title={user.email}>{user.email}</div>}
          <Link to="/privacy" className="sidebar-privacy-link" onClick={() => setMenuOpen(false)}>
            Privacy &amp; Data
          </Link>
          <button type="button" className="sidebar-logout" onClick={handleLogout}>
            <IconLogout />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Main page content */}
      <main className="app-main">{children}</main>
    </div>
  );
}
