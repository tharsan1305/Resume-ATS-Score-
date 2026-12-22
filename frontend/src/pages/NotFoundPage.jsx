import { Link } from "react-router-dom";
import { IconLogo } from "../components/Icons.jsx";
import { useAuth } from "../context/AuthContext.jsx";

export default function NotFoundPage() {
  const { user } = useAuth();
  const target = user ? (user.role === "admin" ? "/admin" : "/dashboard") : "/";
  const label = user ? "Go to Dashboard" : "Back to Home";

  return (
    <main className="loading-screen">
      <section className="card not-found-card">
        <span className="brand-icon" style={{ margin: "0 auto 0.75rem" }}>
          <IconLogo size={22} />
        </span>
        <span className="status-badge badge-amber">Error 404</span>
        <h1 className="not-found-title">Page not found</h1>
        <p className="subtitle">
          The page you are looking for doesn&apos;t exist or may have been moved.
        </p>
        <div className="actions" style={{ justifyContent: "center" }}>
          <Link to={target} className="btn btn-primary">
            {label}
          </Link>
          {!user && (
            <Link to="/login" className="btn btn-secondary">
              Log In
            </Link>
          )}
        </div>
      </section>
    </main>
  );
}
