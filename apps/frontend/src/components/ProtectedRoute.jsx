import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";

export default function ProtectedRoute({ children }) {
  const { user, token, loading } = useAuth();

  if (loading) {
    return (
      <main className="loading-screen">
        <div className="card loading-card">
          <div className="spinner" aria-hidden="true" />
          <p className="subtitle">Verifying your session...</p>
        </div>
      </main>
    );
  }

  if (!user || !token) {
    return <Navigate to="/login" replace />;
  }

  return children;
}
