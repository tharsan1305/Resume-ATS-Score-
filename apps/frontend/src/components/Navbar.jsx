import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import ServerStatus from "./ServerStatus.jsx";

export default function Navbar() {
  const { signOut } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await signOut();
    navigate("/login", { replace: true });
  };

  return (
    <nav className="navbar">
      <div className="navbar-inner">
        <Link to="/dashboard" className="brand">
          ATS Resume Checker
        </Link>
        <div className="nav-links">
          <NavLink
            to="/dashboard"
            className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}
          >
            Dashboard
          </NavLink>
          <NavLink
            to="/check"
            className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}
          >
            New Check
          </NavLink>
          <button type="button" className="nav-logout" onClick={handleLogout}>
            Logout
          </button>
          <ServerStatus />
        </div>
      </div>
    </nav>
  );
}
