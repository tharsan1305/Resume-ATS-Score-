import { useCallback, useEffect, useState } from "react";
import AppShell from "../components/AppShell.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { apiRequest } from "../lib/api.js";

const ROLES = [
  "Backend Developer",
  "Frontend Developer",
  "Full-Stack Developer",
  "Data Analyst",
  "Cybersecurity Analyst",
  "Machine Learning Engineer",
];

export default function CareerRoadmapPage() {
  const { token } = useAuth();
  const { showToast } = useToast();

  const [roadmaps, setRoadmaps] = useState([]);
  const [selectedRole, setSelectedRole] = useState(ROLES[0]);
  const [active, setActive] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const loadRoadmaps = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest("/api/roadmap", { token });
      if (res.ok && Array.isArray(res.data)) {
        setRoadmaps(res.data);
        if (!active && res.data.length > 0) setActive(res.data[0]);
      }
    } finally {
      setLoading(false);
    }
  }, [token, active]);

  useEffect(() => {
    loadRoadmaps();
  }, [loadRoadmaps]);

  const handleGenerate = async () => {
    setBusy(true);
    try {
      const res = await apiRequest("/api/roadmap/generate", {
        method: "POST",
        token,
        body: { target_role: selectedRole },
      });
      if (res.ok && res.data) {
        setActive(res.data);
        setRoadmaps((prev) => {
          const rest = prev.filter((r) => r.id !== res.data.id);
          return [res.data, ...rest];
        });
        showToast(`Loaded ${selectedRole} roadmap!`, "success");
      }
    } finally {
      setBusy(false);
    }
  };

  const toggleMilestone = async (milestoneId) => {
    if (!active) return;
    const updatedMilestones = (Array.isArray(active.milestones) ? active.milestones : []).map((m) =>
      m.id === milestoneId ? { ...m, completed: !m.completed } : m
    );
    const optimistic = { ...active, milestones: updatedMilestones };
    setActive(optimistic);
    setRoadmaps((prev) => prev.map((r) => (r.id === active.id ? optimistic : r)));

    const res = await apiRequest(`/api/roadmap/${encodeURIComponent(active.id)}/milestones`, {
      method: "PUT",
      token,
      body: { milestones: updatedMilestones },
    });
    if (!res.ok) {
      showToast("Could not save milestone progress.", "error");
    }
  };

  const milestones = Array.isArray(active?.milestones) ? active.milestones : [];
  const doneCount = milestones.filter((m) => m.completed).length;
  const pct = milestones.length ? Math.round((doneCount / milestones.length) * 100) : 0;

  return (
    <AppShell>
      <header className="page-head">
        <div>
          <h1>Personalized Career Roadmap</h1>
          <p className="subtitle">
            Pick a target career, follow practical learning milestones, build real projects, and track your progress.
          </p>
        </div>
      </header>

      <section className="card">
        <div className="actions" style={{ marginTop: 0 }}>
          <select
            aria-label="Target Career Role"
            value={selectedRole}
            onChange={(e) => setSelectedRole(e.target.value)}
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={handleGenerate}>
            {busy ? "Creating..." : "Open / Generate Roadmap"}
          </button>
        </div>

        {roadmaps.length > 0 && (
          <div className="tag-list" style={{ marginTop: "0.85rem" }}>
            {roadmaps.map((rm) => (
              <button
                key={rm.id}
                type="button"
                className={`btn btn-sm ${active?.id === rm.id ? "btn-primary" : "btn-secondary"}`}
                onClick={() => setActive(rm)}
              >
                {rm.target_role}
              </button>
            ))}
          </div>
        )}
      </section>

      {loading ? (
        <section className="card"><div className="skeleton skeleton-box" /></section>
      ) : active ? (
        <section className="card">
          <div className="section-head">
            <h2>{active.target_role}</h2>
            <span className="status-badge status-ok">{doneCount} / {milestones.length} completed ({pct}%)</span>
          </div>
          <div className="bar-track" style={{ marginBottom: "1rem" }}>
            <div className="bar-fill fill-teal" style={{ width: `${pct}%` }} />
          </div>

          <div className="roadmap-list">
            {milestones.map((m) => (
              <label key={m.id} className={`roadmap-item${m.completed ? " done" : ""}`}>
                <input
                  type="checkbox"
                  checked={Boolean(m.completed)}
                  onChange={() => toggleMilestone(m.id)}
                />
                <div>
                  <strong>{m.phase}: {m.title}</strong>
                  <div className="hint">{m.detail}</div>
                  {m.recommended_project && (
                    <div className="hint" style={{ color: "var(--teal-dark)", marginTop: "0.2rem" }}>
                      <strong>Recommended project:</strong> {m.recommended_project}
                    </div>
                  )}
                </div>
              </label>
            ))}
          </div>
        </section>
      ) : (
        <section className="card">
          <div className="empty-state">
            <p className="subtitle">Choose a target role above and click Open / Generate Roadmap.</p>
          </div>
        </section>
      )}
    </AppShell>
  );
}
