import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import AppShell from "../components/AppShell.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { apiRequest, formatDate } from "../lib/api.js";

function ScoreHistoryChart({ points }) {
  if (points.length === 0) return null;
  const w = 640;
  const h = 210;
  const pad = 32;
  const xStep = points.length > 1 ? (w - pad * 2) / (points.length - 1) : 0;
  const coords = points.map((p, i) => ({
    x: points.length > 1 ? pad + i * xStep : w / 2,
    y: h - pad - (Math.max(0, Math.min(100, p.score)) / 100) * (h - pad * 2),
    score: p.score,
    title: p.job_title,
  }));
  const line = coords.map((c) => `${c.x},${c.y}`).join(" ");

  return (
    <div style={{ width: "100%", overflowX: "auto" }}>
      <svg viewBox={`0 0 ${w} ${h}`} style={{ width: "100%", maxHeight: "230px" }} role="img" aria-label="ATS score history chart">
        {[0, 25, 50, 75, 100].map((v) => {
          const y = h - pad - (v / 100) * (h - pad * 2);
          return (
            <g key={v}>
              <line x1={pad} y1={y} x2={w - pad} y2={y} stroke="var(--border)" strokeDasharray="4 4" />
              <text x={8} y={y + 4} fontSize="10" fill="var(--subtle)">{v}</text>
            </g>
          );
        })}
        {coords.length > 1 && <polyline points={line} fill="none" stroke="#4F46E5" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />}
        {coords.map((c, idx) => (
          <g key={idx}>
            <circle cx={c.x} cy={c.y} r="5" fill="#0D9488" stroke="#ffffff" strokeWidth="2" />
            <text x={c.x} y={c.y - 10} textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--text)">
              {c.score}
            </text>
            <text x={c.x} y={h - 10} textAnchor="middle" fontSize="10" fill="var(--subtle)">
              #{idx + 1}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export default function AnalyticsPage() {
  const { token } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [beforeId, setBeforeId] = useState("");
  const [afterId, setAfterId] = useState("");

  useEffect(() => {
    let active = true;
    apiRequest("/api/analytics/overview", { token })
      .then((res) => {
        if (!active || !res.ok || !res.data) return;
        setData(res.data);
        const pts = res.data.points || [];
        if (pts.length >= 2) {
          setBeforeId(pts[pts.length - 2].id);
          setAfterId(pts[pts.length - 1].id);
        } else if (pts.length === 1) {
          setAfterId(pts[0].id);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const points = data?.points || [];
  const before = useMemo(() => points.find((p) => p.id === beforeId), [points, beforeId]);
  const after = useMemo(() => points.find((p) => p.id === afterId), [points, afterId]);

  const newlyMatched = useMemo(() => {
    if (!before || !after) return [];
    const oldSet = new Set(before.matched_keywords.map((k) => k.toLowerCase()));
    return after.matched_keywords.filter((k) => !oldSet.has(k.toLowerCase()));
  }, [before, after]);

  const resolvedSections = useMemo(() => {
    if (!before || !after) return [];
    const newSet = new Set(after.missing_sections.map((s) => s.toLowerCase()));
    return before.missing_sections.filter((s) => !newSet.has(s.toLowerCase()));
  }, [before, after]);

  return (
    <AppShell>
      <header className="page-head">
        <div>
          <h1>Advanced Resume Analytics</h1>
          <p className="subtitle">
            Real score history, keyword trends, category averages, and side-by-side Before/After comparison.
          </p>
        </div>
        <Link to="/check" className="btn btn-primary btn-sm">Run New Check</Link>
      </header>

      {loading ? (
        <section className="card"><div className="skeleton skeleton-box" /></section>
      ) : !data || data.total_checks === 0 ? (
        <section className="card">
          <div className="empty-state">
            <p><strong>No analytics data yet.</strong></p>
            <p className="subtitle">Save at least one ATS resume check to visualize trends.</p>
            <Link to="/check" className="btn btn-primary">Go to Resume Checker</Link>
          </div>
        </section>
      ) : (
        <>
          <div className="stats-grid-4" style={{ marginBottom: "1.25rem" }}>
            <div className="card stat-card"><span className="metric-label">Latest Score</span><span className="stat-value-sm">{data.latest_score ?? "—"} / 100</span></div>
            <div className="card stat-card teal"><span className="metric-label">Best Score</span><span className="stat-value-sm">{data.best_score ?? "—"} / 100</span></div>
            <div className="card stat-card amber"><span className="metric-label">Average Score</span><span className="stat-value-sm">{data.average_score ?? "—"} / 100</span></div>
            <div className="card stat-card">
              <span className="metric-label">Overall Change</span>
              <span className="stat-value-sm">
                {data.score_change == null ? "—" : data.score_change > 0 ? `+${data.score_change}` : data.score_change}
              </span>
            </div>
          </div>

          <section className="card">
            <div className="section-head">
              <h2>Score History Trend</h2>
              <span className="status-badge badge-indigo">{data.total_checks} checks</span>
            </div>
            <ScoreHistoryChart points={points} />
          </section>

          <section className="card">
            <h2>Category Quality Averages</h2>
            <div className="bars-column" style={{ marginTop: "0.85rem" }}>
              {[
                { label: "Keywords & Skills", val: data.avg_keywords, max: 50, color: "fill-indigo" },
                { label: "Experience & Projects", val: data.avg_experience, max: 25, color: "fill-teal" },
                { label: "Required Sections", val: data.avg_sections, max: 15, color: "fill-amber" },
                { label: "Wording & Formatting", val: data.avg_wording, max: 10, color: "fill-indigo" },
              ].map((b) => (
                <div key={b.label}>
                  <div className="bar-row-head">
                    <span>{b.label}</span>
                    <span>{b.val ?? "—"} / {b.max}</span>
                  </div>
                  <div className="bar-track">
                    <div className={`bar-fill ${b.color}`} style={{ width: `${b.val ? (b.val / b.max) * 100 : 0}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="card">
            <h2>Keyword Match vs Missing Across Checks</h2>
            <div className="table-scroll" style={{ marginTop: "0.75rem" }}>
              <table className="evidence-table">
                <thead>
                  <tr>
                    <th>Check</th>
                    <th>Score</th>
                    <th>Matched Keywords</th>
                    <th>Missing Keywords</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {points.map((p, i) => (
                    <tr key={p.id}>
                      <td><Link to={`/result/${encodeURIComponent(p.id)}`}>#{i + 1} {p.job_title}</Link></td>
                      <td><strong>{p.score}/100</strong></td>
                      <td><span className="status-badge status-ok">{p.matched_count}</span></td>
                      <td><span className="status-badge status-error">{p.missing_count}</span></td>
                      <td className="hint">{formatDate(p.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {points.length >= 2 && (
            <section className="card">
              <div className="section-head">
                <h2>Before / After Check Comparison</h2>
                {before && after && (
                  <span className={`status-badge ${after.score - before.score >= 0 ? "status-ok" : "status-error"}`}>
                    {after.score - before.score >= 0 ? `+${after.score - before.score}` : after.score - before.score} pts
                  </span>
                )}
              </div>
              <div className="input-grid" style={{ marginBottom: "1rem" }}>
                <div className="field">
                  <label htmlFor="cmp-before">Before Check</label>
                  <select id="cmp-before" value={beforeId} onChange={(e) => setBeforeId(e.target.value)}>
                    {points.map((p, i) => (
                      <option key={p.id} value={p.id}>#{i + 1} {p.job_title} ({p.score}/100)</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="cmp-after">After Check</label>
                  <select id="cmp-after" value={afterId} onChange={(e) => setAfterId(e.target.value)}>
                    {points.map((p, i) => (
                      <option key={p.id} value={p.id}>#{i + 1} {p.job_title} ({p.score}/100)</option>
                    ))}
                  </select>
                </div>
              </div>

              {before && after && (
                <div className="compare-grid">
                  <div className="compare-card before">
                    <span className="compare-label">Before</span>
                    <h3 style={{ margin: "0.2rem 0" }}>{before.job_title}</h3>
                    <p style={{ margin: 0 }}>Score: <strong>{before.score}/100</strong> • Matched: {before.matched_count} • Missing: {before.missing_count}</p>
                  </div>
                  <div className="compare-card after">
                    <span className="compare-label">After</span>
                    <h3 style={{ margin: "0.2rem 0" }}>{after.job_title}</h3>
                    <p style={{ margin: 0 }}>Score: <strong>{after.score}/100</strong> • Matched: {after.matched_count} • Missing: {after.missing_count}</p>
                    {newlyMatched.length > 0 && (
                      <p className="hint" style={{ marginTop: "0.4rem" }}>
                        <strong>Newly matched:</strong> {newlyMatched.join(", ")}
                      </p>
                    )}
                    {resolvedSections.length > 0 && (
                      <p className="hint" style={{ marginTop: "0.25rem" }}>
                        <strong>Sections fixed:</strong> {resolvedSections.join(", ")}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </AppShell>
  );
}
