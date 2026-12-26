import { NavLink } from "react-router-dom";
import {
  IconBriefcase,
  IconBuilder,
  IconChart,
  IconDashboard,
  IconDocSearch,
  IconPrompts,
  IconRoadmap,
  IconShield,
  IconSpark,
  IconTarget,
  IconUser,
} from "./Icons.jsx";

/** Clean, uncluttered sidebar sections separated by subtle hairline dividers. */
export const NAV_GROUPS = [
  {
    key: "core",
    items: [
      { to: "/dashboard", label: "Dashboard", Icon: IconDashboard },
      { to: "/check", label: "Resume Checker", Icon: IconDocSearch },
      { to: "/builder", label: "AI Resume Builder", Icon: IconBuilder },
      { to: "/coach", label: "AI Resume Coach", Icon: IconSpark },
    ],
  },
  {
    key: "career",
    items: [
      { to: "/jobs", label: "Job Tracker", Icon: IconBriefcase },
      { to: "/interview", label: "Mock Interview", Icon: IconPrompts },
      { to: "/skill-gap", label: "Skill Gap Analyzer", Icon: IconTarget },
      { to: "/roadmap", label: "Career Roadmap", Icon: IconRoadmap },
      { to: "/analytics", label: "Analytics", Icon: IconChart },
    ],
  },
  {
    key: "account",
    items: [
      { to: "/prompts", label: "Prompt Library", Icon: IconPrompts },
      { to: "/profile", label: "Profile & Settings", Icon: IconUser },
    ],
  },
];

export default function SidebarNavigation({
  collapsed = false,
  isAdmin = false,
  onNavigate,
}) {
  const groups = isAdmin
    ? [
        ...NAV_GROUPS,
        {
          key: "admin",
          items: [{ to: "/admin", label: "Admin Panel", Icon: IconShield }],
        },
      ]
    : NAV_GROUPS;

  return (
    <div className="sidebar-scroll">
      <nav className="sidebar-nav" aria-label="Main menu">
        {groups.map((group, idx) => (
          <div
            className={`sidebar-group${idx > 0 ? " has-divider" : ""}`}
            key={group.key}
          >
            {group.items.map(({ to, label, Icon }) => (
              <NavLink
                key={to}
                to={to}
                onClick={onNavigate}
                aria-label={collapsed ? label : undefined}
                data-tooltip={collapsed ? label : undefined}
                className={({ isActive }) =>
                  `sidebar-link${isActive ? " active" : ""}${collapsed ? " is-collapsed" : ""}`
                }
              >
                <span className="sidebar-link-icon" aria-hidden="true">
                  <Icon size={18} />
                </span>
                <span className="sidebar-link-label">{label}</span>
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
    </div>
  );
}
