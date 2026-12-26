import { useEffect } from "react";
import { Link } from "react-router-dom";
import { IconClose, IconLogo } from "./Icons.jsx";
import SidebarFooter from "./SidebarFooter.jsx";
import SidebarNavigation from "./SidebarNavigation.jsx";

/**
 * Mobile slide-in navigation drawer with overlay backdrop and scroll lock.
 */
export default function MobileSidebarDrawer({
  open,
  userEmail,
  isAdmin,
  recentChecks,
  aiStatus,
  theme,
  onToggleTheme,
  onClose,
  onLogout,
}) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  return (
    <>
      <div
        className={`sidebar-backdrop${open ? " open" : ""}`}
        aria-hidden="true"
        onClick={onClose}
      />
      <aside
        id="mobile-sidebar-drawer"
        className={`mobile-drawer${open ? " open" : ""}`}
        aria-label="Mobile navigation"
        aria-hidden={!open}
      >
        <div className="mobile-drawer-head">
          <Link to="/dashboard" className="brand-link" onClick={onClose}>
            <span className="brand-icon">
              <IconLogo size={20} />
            </span>
            <span>ATS Checker</span>
          </Link>
          <button
            type="button"
            className="sidebar-toggle-btn"
            aria-label="Close navigation menu"
            onClick={onClose}
          >
            <IconClose size={20} />
          </button>
        </div>

        <SidebarNavigation
          collapsed={false}
          isAdmin={isAdmin}
          recentChecks={recentChecks}
          onNavigate={onClose}
        />

        <SidebarFooter
          userEmail={userEmail}
          isAdmin={isAdmin}
          collapsed={false}
          aiStatus={aiStatus}
          theme={theme}
          onToggleTheme={onToggleTheme}
          onNavigate={onClose}
          onLogout={onLogout}
        />
      </aside>
    </>
  );
}
