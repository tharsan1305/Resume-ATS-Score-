import { useCallback, useEffect, useState } from "react";
import AppShell from "../components/AppShell.jsx";
import { IconSpark } from "../components/Icons.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { apiRequest, formatDate, friendlyError } from "../lib/api.js";

export default function MockInterviewPage() {
  const { token } = useAuth();
  const { showToast } = useToast();

  const [sessions, setSessions] = useState([]);
  const [active, setActive] = useState(null);
  const [jobTitle, setJobTitle] = useState("");
  const [mode, setMode] = useState("technical");
  const [jobDesc, setJobDesc] = useState("");
  const [resumeText, setResumeText] = useState("");
  const [consent, setConsent] = useState(false);

  const [answers, setAnswers] = useState({});
  const [generating, setGenerating] = useState(false);
  const [evaluatingQ, setEvaluatingQ] = useState("");
  const [error, setError] = useState("");

  const loadSessions = useCallback(async () => {
    const res = await apiRequest("/api/interview/sessions", { token });
    if (res.ok && Array.isArray(res.data)) {
      setSessions(res.data);
      if (!active && res.data.length > 0) setActive(res.data[0]);
    }
  }, [token, active]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const handleGenerate = async (e) => {
    e.preventDefault();
    setError("");
    if (!consent) {
      setError("Check the AI disclosure box before generating interview questions.");
      return;
    }
    if (!jobTitle.trim() || !jobDesc.trim()) {
      setError("Enter both a job title and job description.");
      return;
    }
    setGenerating(true);
    try {
      const res = await apiRequest("/api/interview/generate", {
        method: "POST",
        token,
        body: {
          job_title: jobTitle.trim(),
          mode,
          job_description: jobDesc.trim(),
          resume_text: resumeText.trim(),
          consent: true,
        },
      });
      if (!res.ok) {
        setError(friendlyError(res.data?.error, "Could not generate questions."));
        return;
      }
      setSessions((prev) => [res.data, ...prev]);
      setActive(res.data);
      showToast("Generated 5 interview questions!", "success");
    } finally {
      setGenerating(false);
    }
  };

  const evaluateAnswer = async (qText) => {
    setError("");
    const ans = (answers[qText] || "").trim();
    if (!ans) {
      setError("Type your answer first before evaluating.");
      return;
    }
    if (!consent) {
      setError("Check the AI disclosure box to evaluate your answer.");
      return;
    }
    setEvaluatingQ(qText);
    try {
      const res = await apiRequest("/api/interview/evaluate", {
        method: "POST",
        token,
        body: { session_id: active.id, question: qText, answer: ans, consent: true },
      });
      if (!res.ok) {
        setError(friendlyError(res.data?.error, "Could not evaluate answer."));
        return;
      }
      const updated = {
        ...active,
        evaluations: [...(Array.isArray(active.evaluations) ? active.evaluations : []), res.data],
      };
      setActive(updated);
      setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      showToast(`Feedback ready — Score: ${res.data.score}/10`, "success");
    } finally {
      setEvaluatingQ("");
    }
  };

  const deleteSession = async (id) => {
    const res = await apiRequest(`/api/interview/sessions/${encodeURIComponent(id)}`, {
      method: "DELETE",
      token,
    });
    if (res.ok) {
      const next = sessions.filter((s) => s.id !== id);
      setSessions(next);
      if (active?.id === id) setActive(next[0] || null);
      showToast("Session deleted.", "success");
    }
  };

  return (
    <AppShell>
      <header className="page-head">
        <div>
          <h1><IconSpark size={22} /> AI Mock Interview</h1>
          <p className="subtitle">
            Practice Technical or HR interview questions generated from your target job description and get real Groq feedback.
          </p>
        </div>
      </header>

      <section className="card">
        <h2>Start New Mock Interview</h2>
        <form onSubmit={handleGenerate} style={{ marginTop: "0.75rem" }}>
          <div className="input-grid" style={{ marginBottom: "0.75rem" }}>
            <div className="field">
              <label htmlFor="mi-title">Target Job Title</label>
              <input
                id="mi-title"
                placeholder="e.g., Backend Developer Intern"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="mi-mode">Interview Mode</label>
              <select id="mi-mode" value={mode} onChange={(e) => setMode(e.target.value)}>
                <option value="technical">Technical Interview</option>
                <option value="hr">HR / Behavioral Interview</option>
              </select>
            </div>
          </div>

          <div className="input-grid" style={{ marginBottom: "0.75rem" }}>
            <div className="field">
              <label htmlFor="mi-jd">Job Description</label>
              <textarea
                id="mi-jd"
                rows={4}
                value={jobDesc}
                onChange={(e) => setJobDesc(e.target.value)}
                placeholder="Paste job requirements..."
              />
            </div>
            <div className="field">
              <label htmlFor="mi-res">Resume Context (optional)</label>
              <textarea
                id="mi-res"
                rows={4}
                value={resumeText}
                onChange={(e) => setResumeText(e.target.value)}
                placeholder="Paste your key projects/skills..."
              />
            </div>
          </div>

          <label className="consent-row" style={{ marginBottom: "0.75rem" }}>
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span className="hint">
              I agree to send job/resume text and my answers to Groq AI for interview practice and feedback.
            </span>
          </label>

          {error && <div className="alert alert-error">{error}</div>}
          <button type="submit" className="btn btn-primary" disabled={generating}>
            {generating ? "Generating questions..." : "Generate 5 Questions"}
          </button>
        </form>
      </section>

      {sessions.length > 0 && (
        <section className="card">
          <div className="section-head">
            <h2>Saved Sessions ({sessions.length})</h2>
          </div>
          <div className="tag-list">
            {sessions.map((s) => (
              <div key={s.id} className="draft-chip">
                <button
                  type="button"
                  className={`btn btn-sm ${active?.id === s.id ? "btn-primary" : "btn-secondary"}`}
                  onClick={() => setActive(s)}
                >
                  {s.job_title} ({s.mode})
                </button>
                <button
                  type="button"
                  className="btn-danger-outline btn-sm"
                  onClick={() => deleteSession(s.id)}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {active && (
        <section className="card">
          <div className="section-head">
            <h2>{active.job_title} — {active.mode === "hr" ? "HR" : "Technical"} Practice</h2>
            <span className="hint">{formatDate(active.created_at)}</span>
          </div>
          <div className="corrections-stack">
            {(Array.isArray(active.questions) ? active.questions : []).map((q, idx) => {
              const qText = q.question || String(q);
              const evals = (Array.isArray(active.evaluations) ? active.evaluations : []).filter(
                (ev) => ev.question === qText
              );
              const latestEval = evals[evals.length - 1];
              return (
                <div className="explain-card" key={idx}>
                  <div className="section-head" style={{ marginBottom: "0.35rem" }}>
                    <strong>Q{idx + 1}. {qText}</strong>
                    {q.focus && <span className="status-badge badge-indigo">{q.focus}</span>}
                  </div>
                  <div className="field" style={{ marginTop: "0.5rem" }}>
                    <textarea
                      rows={3}
                      placeholder="Type your answer here..."
                      value={answers[qText] || ""}
                      onChange={(e) => setAnswers({ ...answers, [qText]: e.target.value })}
                    />
                  </div>
                  <div className="actions" style={{ marginTop: "0.5rem" }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={Boolean(evaluatingQ)}
                      onClick={() => evaluateAnswer(qText)}
                    >
                      {evaluatingQ === qText ? "Evaluating..." : "Evaluate Answer"}
                    </button>
                  </div>

                  {latestEval && (
                    <div className="compare-card after" style={{ marginTop: "0.75rem" }}>
                      <div className="section-head" style={{ marginBottom: "0.25rem" }}>
                        <span className="compare-label">AI Feedback</span>
                        <span className="status-badge status-ok">{latestEval.score} / 10</span>
                      </div>
                      <p style={{ margin: "0.25rem 0" }}><strong>Strengths:</strong> {latestEval.strengths}</p>
                      <p style={{ margin: "0.25rem 0" }}><strong>Improvements:</strong> {latestEval.improvements}</p>
                      {latestEval.sample_direction && (
                        <p className="hint" style={{ margin: "0.25rem 0 0" }}>
                          <strong>Suggested angle:</strong> {latestEval.sample_direction}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </AppShell>
  );
}
