import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AppShell from "../components/AppShell.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { apiRequest } from "../lib/api.js";

const PROGRESS_OPTIONS = ["To Learn", "Learning", "Learned"];

export default function SkillGapPage() {
  const { token } = useAuth();
  const { showToast } = useToast();

  const [gap, setGap] = useState({ total_checks_analyzed: 0, matched_skills: [], missing_skills: [] });
  const [progress, setProgress] = useState({});
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [gapRes, progRes] = await Promise.all([
        apiRequest("/api/skills/gap", { token }),
        apiRequest("/api/skills/progress", { token }),
      ]);
      if (gapRes.ok && gapRes.data) setGap(gapRes.data);
      if (progRes.ok && Array.isArray(progRes.data)) {
        const map = {};
        progRes.data.forEach((p) => { map[p.skill] = p.status; });
        setProgress(map);
      }
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const setSkillStatus = async (skill, status) => {
    const res = await apiRequest("/api/skills/progress", {
      method: "PUT",
      token,
      body: { skill, status },
    });
    if (res.ok) {
      setProgress((prev) => ({ ...prev, [skill]: status }));
      showToast(`Marked "${skill}" as ${status}.`, "success");
    }
  };

  return (
    <AppShell>
      <header className="page-head">
        <div>
          <h1>Skill Gap Analyzer</h1>
          <p className="subtitle">
            Aggregates real matched and missing skills across all your saved ATS resume checks.
          </p>
        </div>
        <Link to="/check" className="btn btn-primary btn-sm">Run New Check</Link>
      </header>

      {loading ? (
        <section className="card"><div className="skeleton skeleton-box" /></section>
      ) : gap.total_checks_analyzed === 0 ? (
        <section className="card">
          <div className="empty-state">
            <p><strong>No ATS checks saved yet.</strong></p>
            <p className="subtitle">Run at least one resume check to see your real skill gaps.</p>
            <Link to="/check" className="btn btn-primary">Go to Resume Checker</Link>
          </div>
        </section>
      ) : (
        <>
          <div className="stats-grid-3" style={{ marginBottom: "1.25rem" }}>
            <div className="card stat-card"><span className="metric-label">Checks Analyzed</span><span className="stat-value-sm">{gap.total_checks_analyzed}</span></div>
            <div className="card stat-card teal"><span className="metric-label">Matched Skills</span><span className="stat-value-sm">{gap.matched_skills.length}</span></div>
            <div className="card stat-card amber"><span className="metric-label">Missing Skills</span><span className="stat-value-sm">{gap.missing_skills.length}</span></div>
          </div>

          <section className="card">
            <div className="section-head">
              <h2>Priority Missing Skills to Learn</h2>
              <span className="status-badge badge-amber">Track your progress</span>
            </div>
            {gap.missing_skills.length === 0 ? (
              <p className="subtitle">No missing skills found across your saved checks!</p>
            ) : (
              <div className="checks-list">
                {gap.missing_skills.map((item) => {
                  const st = progress[item.skill] || "To Learn";
                  return (
                    <div className="check-row" key={item.skill}>
                      <div className="check-info">
                        <div className="resume-row-title">
                          <span className="check-title">{item.skill}</span>
                          <span className="status-badge status-error">
                            Missing in {item.frequency} check{item.frequency === 1 ? "" : "s"}
                          </span>
                        </div>
                        <span className="check-meta">{item.learning_tip}</span>
                      </div>
                      <div className="check-right">
                        <select
                          aria-label={`Status for ${item.skill}`}
                          value={st}
                          onChange={(e) => setSkillStatus(item.skill, e.target.value)}
                        >
                          {PROGRESS_OPTIONS.map((o) => (
                            <option key={o} value={o}>{o}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="card">
            <h2>Verified Matched Skills</h2>
            <div className="tag-list" style={{ marginTop: "0.75rem" }}>
              {gap.matched_skills.length === 0 ? (
                <span className="tag-empty">No matched skills recorded yet.</span>
              ) : (
                gap.matched_skills.map((item) => (
                  <span key={item.skill} className="tag tag-matched">
                    {item.skill} ({item.frequency})
                  </span>
                ))
              )}
            </div>
          </section>
        </>
      )}
    </AppShell>
  );
}
