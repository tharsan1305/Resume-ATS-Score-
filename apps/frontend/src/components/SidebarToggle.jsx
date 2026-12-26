import { IconClose, IconMenu, IconSidebarToggle } from "./Icons.jsx";

/**
 * Reusable header toggle button for desktop/tablet collapse and mobile slide-in drawer.
 */
export default function SidebarToggle({
  isOpen,
  onClick,
  variant = "desktop",
  controlsId,
}) {
  const isMobile = variant === "mobile";
  const label = isMobile
    ? isOpen
      ? "Close navigation menu"
      : "Open navigation menu"
    : isOpen
    ? "Collapse sidebar"
    : "Expand sidebar";

  return (
    <button
      type="button"
      className={`sidebar-toggle-btn${isMobile ? " mobile-only" : " desktop-only"}`}
      aria-label={label}
      aria-expanded={isOpen}
      aria-controls={controlsId}
      title={label}
      onClick={onClick}
    >
      {isMobile ? (
        isOpen ? <IconClose size={20} /> : <IconMenu size={20} />
      ) : (
        <IconSidebarToggle size={18} />
      )}
    </button>
  );
}
