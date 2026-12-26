import { Link } from "react-router-dom";
import { IconLogout, IconMoon, IconSun } from "./Icons.jsx";

function getInitials(email) {
  const name = String(email || "").split("@")[0].replace(/[^a-zA-Z0-9]/g, "");
  return (name.slice(0, 2) || "ST").toUpperCase();
}

export default function SidebarFooter({
  userEmail,
  isAdmin = false,
  collapsed = false,
  theme = "light",
  onToggleTheme,
  onNavigate,
  onLogout,
}) {
  const initials = getInitials(userEmail);
  const roleLabel = isAdmin ? "Admin" : "Student";
  const isDark = theme === "dark";

  return (
    <div className={`sidebar-footer${collapsed ? " is-collapsed" : ""}`}>
      {/* Account chip + Light/Dark theme toggle */}
      {userEmail && (
        <div className={`sidebar-utility-row${collapsed ? " is-collapsed" : ""}`}>
          <Link
            to="/profile"
            onClick={onNavigate}
            className={`sidebar-account${collapsed ? " is-collapsed" : ""}`}
            style={collapsed ? undefined : { flex: 1, minWidth: 0 }}
            title={userEmail}
            data-tooltip={collapsed ? userEmail : undefined}
            aria-label={collapsed ? `Account: ${userEmail}` : undefined}
          >
            <span className="sidebar-avatar" aria-hidden="true">
              {initials}
            </span>
            {!collapsed && (
              <span className="sidebar-account-meta">
                <span className="sidebar-account-email">{userEmail}</span>
                <span className="sidebar-account-role">{roleLabel}</span>
              </span>
            )}
          </Link>

          <button
            type="button"
            onClick={onToggleTheme}
            className="sidebar-theme-btn"
            aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
            data-tooltip={collapsed ? (isDark ? "Light mode" : "Dark mode") : undefined}
            title={isDark ? "Switch to light mode" : "Switch to dark mode"}
          >
            {isDark ? <IconSun size={16} /> : <IconMoon size={16} />}
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={onLogout}
        aria-label="Logout"
        data-tooltip={collapsed ? "Logout" : undefined}
        className={`sidebar-logout${collapsed ? " is-collapsed" : ""}`}
      >
        <span className="sidebar-link-icon" aria-hidden="true">
          <IconLogout size={18} />
        </span>
        <span className="sidebar-link-label">Logout</span>
      </button>
    </div>
  );
}
