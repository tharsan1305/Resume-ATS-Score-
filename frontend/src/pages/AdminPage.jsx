import { useEffect, useState } from "react";
import AppShell from "../components/AppShell.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { apiRequest, friendlyError } from "../lib/api.js";

export default function AdminPage() {
  const { token } = useAuth();
  const [status, setStatus] = useState("checking");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    apiRequest("/api/admin/ping", { token })
      .then((res) => {
        if (!active) return;
        if (!res.ok) {
          setStatus("error");
          setError(friendlyError(res.data?.error, "Admin verification failed."));
          return;
        }
        setStatus("ok");
      })
      .catch((err) => {
        if (!active) return;
        setStatus("error");
        setError(friendlyError(err?.message, "Could not verify admin access."));
      });

    return () => {
      active = false;
    };
  }, [token]);

  return (
    <AppShell>
      <section className="welcome-banner">
        <div>
          <h1>Admin Dashboard</h1>
          <p>Protected area verified by the backend admin role check.</p>
        </div>
        <span className={`status-badge ${status === "ok" ? "status-ok" : status === "error" ? "status-error" : "status-checking"}`}>
          {status === "ok" ? "Admin verified" : status === "error" ? "Denied" : "Verifying..."}
        </span>
      </section>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      <section className="card">
        <div className="section-head">
          <h2>Stage 1 Role Verification</h2>
          <span className="status-badge badge-indigo">Coming in Stage 4</span>
        </div>
        <p className="subtitle">
          Your admin role has been verified against <code>public.user_roles</code> on{" "}
          <code>GET /api/admin/ping</code>. The full Admin overview (total students, total checks,
          average score), student search &amp; filters (department, section, year), and view-only
          student details will be built in Stage 4.
        </p>
      </section>
    </AppShell>
  );
}
