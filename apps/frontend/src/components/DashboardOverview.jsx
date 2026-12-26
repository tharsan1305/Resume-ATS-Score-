import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { apiRequest, formatDate, friendlyError } from "../lib/api.js";

const ACTIVITY_LABELS = {
  check: "Check",
  builder: "Builder",
  job: "Jobs",
  coach: "Coach",
};

function Stat({ label, value, href }) {
  const body = (
    <>
      <span className="stat-value">{value}</span>
      <span className="hint">{label}</span>
    </>
  );
  return href ? (
    <Link to={href} className="card stat-card" style={{ textDecoration: "none", color: "inherit" }}>
      {body}
    </Link>
  ) : (
    <div className="card stat-card">{body}</div>
  );
}

/**
 * Real activity counts, recent activity and next steps from /api/dashboard/overview.
 * Shows an explicit empty state instead of placeholder numbers.
 */
export default function DashboardOverview() {
  const { token } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    apiRequest("/api/dashboard/overview", { token })
      .then((res) => {
        if (cancelled) return;
        if (res.ok) setData(res.data);
        else setError(friendlyError(res.data?.error, "Could not load your dashboard overview."));
      })
      .catch((err) => {
        if (!cancelled) setError(friendlyError(err?.message, "Could not reach the server."));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (loading) {
    return (
      <section className="card" aria-busy="true">
        <div className="skeleton skeleton-line" />
        <div className="skeleton skeleton-line" />
      </section>
    );
  }

  if (error) {
    return (
      <section className="card">
        <div className="alert alert-error" role="alert">{error}</div>
      </section>
    );
  }

  const c = data.counts;
  const isEmpty =
    c.total_checks === 0 && c.resumes_created === 0 && c.job_applications_tracked === 0 && c.coach_questions === 0;

  return (
    <section aria-label="Your progress" style={{ display: "grid", gap: "1rem", marginBottom: "1.25rem" }}>
      <div className="profile-grid">
        <Stat label="Resume checks" value={c.total_checks} href="/check" />
        <Stat label="Builder drafts" value={c.resumes_created} href="/builder" />
        <Stat label="AI suggestions accepted" value={c.ai_suggestions_accepted} href="/coach" />
        <Stat label="Applications tracked" value={c.job_applications_tracked} href="/jobs" />
      </div>

      {isEmpty ? (
        <div className="card">
          <h2>Start with one resume check</h2>
          <p className="hint">
            Your activity, scores and next steps appear here as you use the app. Nothing is shown until it exists.
          </p>
          <Link to="/check" className="btn btn-primary btn-sm">Run a resume check</Link>
        </div>
      ) : (
        <div className="profile-grid">
          <div className="card">
            <h3>Recommended next steps</h3>
            {data.recommendations.length === 0 ? (
              <p className="hint">No recommendations right now.</p>
            ) : (
              <ul>
                {data.recommendations.map((r, i) => (
                  <li key={`${r.kind}-${i}`} style={{ marginBottom: "0.4rem" }}>
                    <Link to={r.href}>{r.text}</Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="card">
            <h3>Recent activity</h3>
            {data.recent_activity.length === 0 ? (
              <p className="hint">No activity yet.</p>
            ) : (
              <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "0.5rem" }}>
                {data.recent_activity.map((a, i) => (
                  <li key={`${a.kind}-${a.at}-${i}`}>
                    <Link to={a.href} style={{ textDecoration: "none", color: "inherit" }}>
                      <span className="hint">{ACTIVITY_LABELS[a.kind] || a.kind} · {formatDate(a.at)}</span>
                      <br />
                      <strong>{a.title}</strong>: {a.detail}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
