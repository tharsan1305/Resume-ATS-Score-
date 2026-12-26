import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AppShell from "../components/AppShell.jsx";
import ConfirmModal from "../components/ConfirmModal.jsx";
import { IconPlus } from "../components/Icons.jsx";
import CompareChecks from "../components/CompareChecks.jsx";
import DashboardOverview from "../components/DashboardOverview.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { apiRequest, formatDate, friendlyError } from "../lib/api.js";

function ProgressChart({ points }) {
  if (!Array.isArray(points) || points.length === 0) {
    return (
      <div className="empty-state">
        <p className="subtitle">Run your first resume check to start tracking score progress.</p>
      </div>
    );
  }

  const width = 620;
  const height = 210;
  const padX = 44;
  const padTop = 22;
  const padBottom = 38;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;

  const coords = points.map((pt, idx) => {
    const x =
      points.length === 1 ? padX + plotW / 2 : padX + (idx / (points.length - 1)) * plotW;
    const y = padTop + (1 - Math.max(0, Math.min(100, pt.score)) / 100) * plotH;
    return { ...pt, x, y };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ");

  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(
          1
        )} L ${coords[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : "";

  return (
    <div className="chart-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="progress-svg"
        role="img"
        aria-label="ATS score progress chart"
      >
        <defs>
          <linearGradient id="progressArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#4F46E5" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#0D9488" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {[0, 25, 50, 75, 100].map((tick) => {
          const y = padTop + (1 - tick / 100) * plotH;
          return (
            <g key={tick}>
              <line
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="#e2e8f0"
                strokeDasharray={tick === 0 ? undefined : "4 4"}
              />
              <text x={padX - 10} y={y + 4} textAnchor="end" fontSize="11" fill="#64748b">
                {tick}
              </text>
            </g>
          );
        })}

        {areaPath && <path d={areaPath} fill="url(#progressArea)" />}
        {coords.length > 1 && (
          <path
            d={linePath}
            fill="none"
            stroke="#4F46E5"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {coords.map((c, idx) => (
          <g key={c.id}>
            <title>
              {c.job_title}: {c.score}/100 ({formatDate(c.created_at)})
            </title>
            <circle cx={c.x} cy={c.y} r="6" fill="#0D9488" stroke="#ffffff" strokeWidth="2.5" />
            <text
              x={c.x}
              y={c.y - 11}
              textAnchor="middle"
              fontSize="11"
              fontWeight="700"
              fill="#0F172A"
            >
              {c.score}
            </text>
            <text
              x={c.x}
              y={height - 14}
              textAnchor="middle"
              fontSize="10"
              fill="#64748b"
            >
              #{idx + 1}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export default function DashboardPage() {
  const { user, token } = useAuth();
  const { showToast } = useToast();

  const [profile, setProfile] = useState(null);
  const [profileBadge, setProfileBadge] = useState({ text: "Loading...", cls: "status-checking" });

  const [stats, setStats] = useState({
    latest_score: null,
    best_score: null,
    average_score: null,
    total_checks: 0,
  });
  const [progress, setProgress] = useState([]);
  const [fixes, setFixes] = useState(null);
  const [checks, setChecks] = useState([]);
  const [checksBadge, setChecksBadge] = useState({ text: "Loading...", cls: "status-checking" });

  const [loadingData, setLoadingData] = useState(true);
  const [error, setError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoadingData(true);
    setError("");
    try {
      const [profileRes, analysesRes, statsRes, progressRes, fixesRes] = await Promise.all([
        apiRequest("/api/profile", { token }),
        apiRequest("/api/analyses", { token }),
        apiRequest("/api/dashboard/stats", { token }),
        apiRequest("/api/dashboard/progress", { token }),
        apiRequest("/api/dashboard/fixes", { token }),
      ]);

      if (!profileRes.ok) {
        setProfileBadge({ text: "DB error", cls: "status-error" });
        setError(
          friendlyError(
            profileRes.data?.error,
            "Database is not connected yet. Check DATABASE_URL in backend/.env and run db/schema.sql."
          )
        );
      } else if (profileRes.data && profileRes.data.user_id) {
        setProfile(profileRes.data);
        setProfileBadge({ text: "Saved in DB", cls: "status-ok" });
      } else {
        setProfile(null);
        setProfileBadge({ text: "Incomplete", cls: "status-checking" });
      }

      if (analysesRes.ok) {
        const list = Array.isArray(analysesRes.data?.checks) ? analysesRes.data.checks : [];
        setChecks(list);
        setChecksBadge({
          text: `${list.length} check${list.length === 1 ? "" : "s"}`,
          cls: list.length > 0 ? "status-ok" : "status-checking",
        });
      } else {
        setChecksBadge({ text: "DB error", cls: "status-error" });
      }

      if (statsRes.ok && statsRes.data) {
        setStats(statsRes.data);
      }
      if (progressRes.ok && Array.isArray(progressRes.data)) {
        setProgress(progressRes.data);
      }
      if (fixesRes.ok && fixesRes.data) {
        setFixes(fixesRes.data);
      }
    } catch (err) {
      setError(friendlyError(err?.message, "Could not load dashboard data right now."));
    } finally {
      setLoadingData(false);
    }
  }, [token]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await apiRequest(`/api/analyses/${encodeURIComponent(deleteTarget.id)}`, {
        method: "DELETE",
        token,
      });
      if (!res.ok) {
        showToast(friendlyError(res.data?.error, "Could not delete this check."), "error");
        return;
      }
      showToast("Check deleted along with its saved resume and job description.", "success");
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(friendlyError(err?.message, "Network error while deleting check."), "error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AppShell>
      {/* Gradient welcome banner */}
      <section className="welcome-banner">
        <div>
          <h1>Welcome back, {profile?.full_name || user?.email || "Student"}</h1>
          <p>Track your estimated ATS scores, progress over time, and fixes to do.</p>
        </div>
        <Link to="/check" className="btn btn-light">
          <IconPlus size={18} />
          <span>New check</span>
        </Link>
      </section>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      {/* 3 stat cards */}
      <section className="stats-grid-3">
        <div className="card stat-card">
          <span className="metric-label">Latest Score</span>
          <span className="stat-value">
            {loadingData
              ? "—"
              : typeof stats.latest_score === "number"
              ? `${stats.latest_score} / 100`
              : "—"}
          </span>
          <span className="hint">Most recent saved check</span>
        </div>

        <div className="card stat-card teal">
          <span className="metric-label">Best Score</span>
          <span className="stat-value">
            {loadingData
              ? "—"
              : typeof stats.best_score === "number"
              ? `${stats.best_score} / 100`
              : "—"}
          </span>
          <span className="hint">Highest saved score</span>
        </div>

        <div className="card stat-card amber">
          <span className="metric-label">Total Checks</span>
          <span className="stat-value">{loadingData ? "—" : stats.total_checks}</span>
          <span className="hint">
            {typeof stats.average_score === "number"
              ? `Avg score: ${stats.average_score}/100`
              : "Saved in your account"}
          </span>
        </div>
      </section>

      {/* Progress chart + Fixes to do */}
      <div className="dashboard-split">
        <section className="card" style={{ marginBottom: 0 }}>
          <div className="section-head">
            <h2>Score Progress</h2>
            <span className="status-badge badge-indigo">
              {progress.length} check{progress.length === 1 ? "" : "s"}
            </span>
          </div>
          {loadingData ? (
            <div className="skeleton skeleton-box" />
          ) : (
            <ProgressChart points={progress} />
          )}
        </section>

        <section className="card" style={{ marginBottom: 0 }}>
          <div className="section-head">
            <h2>Fixes to Do</h2>
            {fixes?.latest_analysis_id && (
              <Link
                to={`/result/${encodeURIComponent(fixes.latest_analysis_id)}`}
                className="btn btn-secondary btn-sm"
              >
                Open latest
              </Link>
            )}
          </div>

          {loadingData ? (
            <>
              <div className="skeleton skeleton-line" />
              <div className="skeleton skeleton-line" />
              <div className="skeleton skeleton-line short" />
            </>
          ) : !fixes?.latest_analysis_id ? (
            <div className="empty-state">
              <p className="subtitle">No fixes yet. Run a resume check to see what to improve.</p>
            </div>
          ) : (
            <div className="fixes-stack">
              <p className="hint" style={{ margin: 0 }}>
                From latest check: <strong>{fixes.latest_job_title}</strong>
              </p>

              {fixes.missing_sections.length > 0 && (
                <div>
                  <span className="metric-label">Missing sections</span>
                  <div className="tag-list" style={{ marginTop: "0.35rem" }}>
                    {fixes.missing_sections.map((s) => (
                      <span className="tag tag-section" key={s}>
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {fixes.missing_keywords.length > 0 && (
                <div>
                  <span className="metric-label">Top missing keywords</span>
                  <div className="tag-list" style={{ marginTop: "0.35rem" }}>
                    {fixes.missing_keywords.slice(0, 8).map((k) => (
                      <span className="tag tag-missing" key={k}>
                        {k}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {fixes.suggestions.length > 0 ? (
                <ul className="suggestions-list">
                  {fixes.suggestions.slice(0, 3).map((s, idx) => (
                    <li key={idx}>{s}</li>
                  ))}
                </ul>
              ) : (
                <p className="subtitle">No major formatting fixes detected on your latest check!</p>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Past checks */}
      <section className="card" style={{ marginTop: "1.25rem" }}>
        <div className="section-head">
          <h2>Past Checks</h2>
          <span className={`status-badge ${checksBadge.cls}`}>{checksBadge.text}</span>
        </div>

        {loadingData ? (
          <>
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-line" />
          </>
        ) : checks.length === 0 ? (
          <div className="empty-state">
            <p>
              <strong>No saved checks yet.</strong>
            </p>
            <p className="subtitle">
              Click <strong>New check</strong> to analyze a resume and save your first result.
            </p>
            <Link to="/check" className="btn btn-primary">
              New check
            </Link>
          </div>
        ) : (
          <div className="checks-list">
            {checks.map((item) => (
              <div className="check-row" key={item.id}>
                <div className="check-info">
                  <span className="check-title">{item.job_title || "Untitled Job"}</span>
                  <span className="check-meta">
                    {item.file_name || "Pasted resume"}
                    {item.created_at ? ` • ${formatDate(item.created_at)}` : ""}
                  </span>
                </div>
                <div className="check-right">
                  <span className="check-score">
                    {typeof item.score === "number" ? `${item.score} / 100` : "Not scored yet"}
                  </span>
                  <Link
                    to={`/result/${encodeURIComponent(item.id)}`}
                    className="btn btn-secondary btn-sm"
                  >
                    View
                  </Link>
                  <button
                    type="button"
                    className="btn-danger btn-sm"
                    onClick={() => setDeleteTarget(item)}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <DashboardOverview />

      {/* Compare any two saved checks */}
      <CompareChecks checks={checks} />

      {/* Student profile summary */}
      <section className="card">
        <div className="section-head">
          <h2>Student Profile</h2>
          <div className="actions-inline">
            <span className={`status-badge ${profileBadge.cls}`}>{profileBadge.text}</span>
            <Link to="/profile" className="btn btn-secondary btn-sm">
              Edit Profile
            </Link>
          </div>
        </div>
        <div className="profile-grid">
          <div className="metric-box">
            <span className="metric-label">Name</span>
            <span className="profile-value">{profile?.full_name || "—"}</span>
          </div>
          <div className="metric-box">
            <span className="metric-label">Department</span>
            <span className="profile-value">{profile?.dept || "—"}</span>
          </div>
          <div className="metric-box">
            <span className="metric-label">Section</span>
            <span className="profile-value">{profile?.sec || "—"}</span>
          </div>
          <div className="metric-box">
            <span className="metric-label">SPRN Number</span>
            <span className="profile-value">{profile?.sprn_number || "—"}</span>
          </div>
          <div className="metric-box">
            <span className="metric-label">Year</span>
            <span className="profile-value">{profile?.year || "—"}</span>
          </div>
          <div className="metric-box">
            <span className="metric-label">Phone Number</span>
            <span className="profile-value">{profile?.phone_number || "—"}</span>
          </div>
          <div className="metric-box profile-wide">
            <span className="metric-label">Email ID</span>
            <span className="profile-value">{profile?.email || user?.email || "—"}</span>
          </div>
        </div>
      </section>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete saved check?"
        message={`This will permanently delete "${deleteTarget?.job_title || "Untitled Job"}" along with its saved resume and job description.`}
        confirmLabel="Delete"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => !deleting && setDeleteTarget(null)}
      />
    </AppShell>
  );
}
