import { Link } from "react-router-dom";
import { IconLogo } from "./Icons.jsx";
import SidebarFooter from "./SidebarFooter.jsx";
import SidebarNavigation from "./SidebarNavigation.jsx";
import SidebarToggle from "./SidebarToggle.jsx";

/**
 * Desktop and tablet collapsible sidebar (260px expanded, 72px collapsed).
 */
export default function Sidebar({
  collapsed,
  onToggle,
  userEmail,
  isAdmin,
  recentChecks,
  aiStatus,
  theme,
  onToggleTheme,
  onLogout,
}) {
  return (
    <aside
      id="desktop-sidebar"
      className={`sidebar${collapsed ? " collapsed" : ""}`}
      aria-label="Main navigation"
    >
      <div className={`sidebar-head${collapsed ? " is-collapsed" : ""}`}>
        <Link
          to="/dashboard"
          className="brand-link sidebar-brand-link"
          aria-label="ATS Checker Dashboard"
          data-tooltip={collapsed ? "ATS Checker" : undefined}
        >
          <span className="brand-icon">
            <IconLogo size={20} />
          </span>
          <span className="sidebar-brand-text">ATS Checker</span>
        </Link>

        <SidebarToggle
          isOpen={!collapsed}
          onClick={onToggle}
          variant="desktop"
          controlsId="desktop-sidebar"
        />
      </div>

      <SidebarNavigation
        collapsed={collapsed}
        isAdmin={isAdmin}
        recentChecks={recentChecks}
      />

      <SidebarFooter
        userEmail={userEmail}
        isAdmin={isAdmin}
        collapsed={collapsed}
        aiStatus={aiStatus}
        theme={theme}
        onToggleTheme={onToggleTheme}
        onLogout={onLogout}
      />
    </aside>
  );
}
