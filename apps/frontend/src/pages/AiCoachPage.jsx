import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import AppShell from "../components/AppShell.jsx";
import CoachAssistant from "../components/CoachAssistant.jsx";
import ConfirmModal from "../components/ConfirmModal.jsx";
import { IconCheck, IconCopy, IconSpark } from "../components/Icons.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { apiRequest, formatDate, friendlyError } from "../lib/api.js";

const COACH_MODULES = [
  {
    key: "improve-summary",
    type: "improve_summary",
    label: "Professional Summary",
    desc: "Tighten your summary using verified facts only.",
  },
  {
    key: "improve-project",
    type: "improve_project",
    label: "Project Descriptions",
    desc: "Sharpen technical clarity, action verbs, and ATS readability.",
  },
  {
    key: "fix-grammar",
    type: "fix_grammar",
    label: "Grammar & Writing",
    desc: "Fix grammar, spelling, repetition, and weak wording.",
  },
  {
    key: "tailor-resume",
    type: "tailor_resume",
    label: "Job Tailoring",
    desc: "Highlight real matches without claiming missing skills.",
  },
  {
    key: "analyze-missing-keywords",
    type: "analyze_missing_keywords",
    label: "Missing Keywords",
    desc: "Understand missing terms and check if phrased differently.",
  },
  {
    key: "improvement-roadmap",
    type: "improvement_roadmap",
    label: "Improvement Roadmap",
    desc: "Prioritized 5-step checklist from your real ATS report.",
  },
];

const MODULE_LABELS = Object.fromEntries(COACH_MODULES.map((m) => [m.type, m.label]));

/** Safe word-level diff rendering (pure React spans, never innerHTML). */
function DiffText({ before, after, mode }) {
  const tokensA = String(before || "").split(/(\s+)/);
  const tokensB = String(after || "").split(/(\s+)/);
  const setA = new Set(tokensA.map((t) => t.toLowerCase().trim()).filter(Boolean));
  const setB = new Set(tokensB.map((t) => t.toLowerCase().trim()).filter(Boolean));

  const tokens = mode === "before" ? tokensA : tokensB;
  const otherSet = mode === "before" ? setB : setA;

  return (
    <p className="diff-paragraph">
      {tokens.map((tok, i) => {
        const clean = tok.toLowerCase().trim();
        const changed = clean.length > 0 && !otherSet.has(clean);
        if (!changed) return <span key={i}>{tok}</span>;
        return (
          <mark
            key={i}
            className={mode === "before" ? "diff-removed" : "diff-added"}
          >
            {tok}
          </mark>
        );
      })}
    </p>
  );
}

export default function AiCoachPage() {
  const { token } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [aiStatus, setAiStatus] = useState({
    configured: false,
    provider: "",
    model: "",
    limit_per_hour: 10,
    remaining_calls: 0,
    tokens_used_last_hour: 0,
  });
  const [testingConn, setTestingConn] = useState(false);
  const [connResult, setConnResult] = useState(null);
  const [rescoring, setRescoring] = useState(false);
  const [checks, setChecks] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [searchParams] = useSearchParams();
  const requestedId = searchParams.get("analysis") || "";
  const [detail, setDetail] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyFilter, setHistoryFilter] = useState("all");

  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyModule, setBusyModule] = useState("");
  const [error, setError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [completedRoadmapIds, setCompletedRoadmapIds] = useState({});

  const loadBase = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [statusRes, analysesRes, historyRes] = await Promise.all([
        apiRequest("/api/ai/config-status", { token }),
        apiRequest("/api/analyses", { token }),
        apiRequest("/api/ai/history", { token }),
      ]);

      if (statusRes.ok && statusRes.data) setAiStatus(statusRes.data);

      if (analysesRes.ok && Array.isArray(analysesRes.data?.checks)) {
        const list = analysesRes.data.checks;
        setChecks(list);
        const requested = list.some((x) => x.id === requestedId) ? requestedId : "";
        setSelectedId((prev) => prev || requested || (list[0]?.id || ""));
      }

      if (historyRes.ok && Array.isArray(historyRes.data)) {
        setHistory(historyRes.data);
      }
    } catch (err) {
      setError(friendlyError(err?.message, "Could not load AI Resume Coach data."));
    } finally {
      setLoading(false);
    }
  }, [token, requestedId]);

  useEffect(() => {
    loadBase();
  }, [loadBase]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let active = true;
    apiRequest(`/api/analyses/${encodeURIComponent(selectedId)}`, { token })
      .then((res) => {
        if (active && res.ok) setDetail(res.data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [selectedId, token]);

  const reloadHistoryAndStatus = async () => {
    const [statusRes, historyRes] = await Promise.all([
      apiRequest("/api/ai/config-status", { token }),
      apiRequest("/api/ai/history", { token }),
    ]);
    if (statusRes.ok && statusRes.data) setAiStatus(statusRes.data);
    if (historyRes.ok && Array.isArray(historyRes.data)) setHistory(historyRes.data);
  };

  const runModule = async (mod) => {
    setError("");
    if (!selectedId) {
      setError("Please run a resume check first so AI Resume Coach has real content to analyze.");
      return;
    }
    if (!aiStatus.configured) {
      setError(
        "AI Not Configured. Add AI_API_KEY (and optionally AI_API_BASE_URL and AI_MODEL) to backend/.env and restart the server."
      );
      return;
    }
    if (!consent) {
      setError("Please check the privacy disclosure box before sending resume text to the AI provider.");
      return;
    }

    setBusyModule(mod.key);
    try {
      const res = await apiRequest(`/api/ai/${mod.key}`, {
        method: "POST",
        token,
        body: { analysis_id: selectedId, consent: true },
      });
      if (!res.ok) {
        setError(friendlyError(res.data?.error, "AI request failed."));
        return;
      }
      showToast(`Generated ${res.data?.items?.length || 0} "${mod.label}" suggestion(s).`, "success");
      await reloadHistoryAndStatus();
    } catch (err) {
      setError(friendlyError(err?.message, "Could not reach the AI service."));
    } finally {
      setBusyModule("");
    }
  };

  const updateStatus = async (itemId, status) => {
    try {
      const res = await apiRequest("/api/ai/accept-suggestion", {
        method: "POST",
        token,
        body: { id: itemId, status },
      });
      if (!res.ok) {
        showToast(friendlyError(res.data?.error, "Could not update suggestion status."), "error");
        return;
      }
      setHistory((prev) => prev.map((h) => (h.id === itemId ? res.data : h)));
      showToast(
        status === "accepted"
          ? "Suggestion accepted into your draft (original resume unchanged)."
          : status === "rejected"
          ? "Suggestion rejected."
          : "Status reset to pending.",
        "success"
      );
    } catch {
      showToast("Network error while updating suggestion.", "error");
    }
  };

  const confirmDeleteHistory = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await apiRequest(`/api/ai/history/${encodeURIComponent(deleteTarget.id)}`, {
        method: "DELETE",
        token,
      });
      if (!res.ok) {
        showToast(friendlyError(res.data?.error, "Could not delete history item."), "error");
        return;
      }
      setHistory((prev) => prev.filter((h) => h.id !== deleteTarget.id));
      setDeleteTarget(null);
      showToast("History item deleted.", "success");
    } catch {
      showToast("Network error while deleting item.", "error");
    } finally {
      setDeleting(false);
    }
  };

  const testConnection = async () => {
    setTestingConn(true);
    setConnResult(null);
    setError("");
    try {
      const res = await apiRequest("/api/ai/test-connection", {
        method: "POST",
        token,
      });
      if (!res.ok) {
        const msg = friendlyError(res.data?.error, "AI connection test failed.");
        setConnResult({ ok: false, message: msg });
        return;
      }
      setConnResult({
        ok: true,
        message: `Connected to ${res.data.provider} (${res.data.model}) in ${res.data.latency_ms} ms${
          res.data.model_verified ? " — model verified" : ""
        }.`,
      });
      await reloadHistoryAndStatus();
    } catch (err) {
      setConnResult({
        ok: false,
        message: friendlyError(err?.message, "Could not reach backend to test AI connection."),
      });
    } finally {
      setTestingConn(false);
    }
  };

  const rescoreDraft = async () => {
    if (!detail || acceptedItems.length === 0) return;
    setRescoring(true);
    setError("");
    try {
      const combinedResume = `${detail.resume_text || ""}\n\n${acceptedDraftText}`.trim();
      const res = await apiRequest("/api/analyses", {
        method: "POST",
        token,
        body: {
          file_name: `${detail.file_name || "Resume"} (AI draft)`,
          resume_text: combinedResume,
          job_title: detail.job_title || "Untitled Job",
          job_description: detail.job_description || "",
          run_ai: false,
        },
      });
      if (!res.ok) {
        setError(friendlyError(res.data?.error, "Could not re-score your draft."));
        return;
      }
      showToast("Re-scored draft with the deterministic ATS engine!", "success");
      navigate(`/result/${encodeURIComponent(res.data.id)}`);
    } catch (err) {
      setError(friendlyError(err?.message, "Could not reach server to re-score draft."));
    } finally {
      setRescoring(false);
    }
  };

  const copyText = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Copied ${label}.`, "success");
    } catch {
      showToast("Could not copy automatically. Select the text and press Ctrl+C.", "error");
    }
  };

  // Real deterministic opportunities count from selected analysis (zero invented stats).
  const missingReqCount = detail?.breakdown?.details?.keyword_analysis?.missing_required?.length
    ?? (Array.isArray(detail?.missing_keywords) ? detail.missing_keywords.length : 0);
  const missingSecCount = Array.isArray(detail?.missing_sections) ? detail.missing_sections.length : 0;
  const opportunitiesCount = Array.isArray(detail?.suggestions) ? detail.suggestions.length : 0;

  // Deterministic roadmap derived from real ATS data (works even when AI is not configured!)
  const deterministicRoadmap = useMemo(() => {
    if (!detail) return [];
    const items = [];
    if (missingSecCount > 0) {
      items.push({
        id: "rm-sections",
        priority: "Priority 1",
        text: `Add missing section heading(s): ${detail.missing_sections.join(", ")}.`,
      });
    } else {
      items.push({
        id: "rm-summary",
        priority: "Priority 1",
        text: "Ensure your professional summary clearly matches the target role using verified facts.",
      });
    }
    items.push({
      id: "rm-projects",
      priority: "Priority 2",
      text: "Improve project bullet points with clear action verbs and technologies you actually used.",
    });
    if (missingReqCount > 0) {
      items.push({
        id: "rm-skills",
        priority: "Priority 3",
        text: "Review missing job keywords — highlight only skills you truly have; learn missing ones before claiming them.",
      });
    }
    items.push({
      id: "rm-metrics",
      priority: "Priority 4",
      text: "Add real measurable outcomes where true (test count, latency, users, or project scope).",
    });
    items.push({
      id: "rm-grammar",
      priority: "Priority 5",
      text: "Check grammar, spelling, duplicate lines, and consistent bullet formatting.",
    });
    return items;
  }, [detail, missingReqCount, missingSecCount]);

  const acceptedItems = history.filter((h) => h.status === "accepted");
  const acceptedDraftText = acceptedItems
    .map((h) => `[${MODULE_LABELS[h.improvement_type] || h.improvement_type}]\n${h.suggested_text}`)
    .join("\n\n");

  const filteredHistory = history.filter((h) => {
    if (historyFilter === "all") return true;
    return h.status === historyFilter;
  });

  return (
    <AppShell>
      {/* Gradient Banner */}
      <section className="welcome-banner">
        <div>
          <h1>
            <IconSpark size={24} /> AI Resume Coach
          </h1>
          <p>
            Evidence-based resume suggestions grounded strictly in your saved resume and ATS report.
          </p>
        </div>
        <span
          className={`status-badge ${
            loading ? "status-checking" : aiStatus.configured ? "status-ok" : "status-checking"
          }`}
        >
          {loading
            ? "Checking AI..."
            : aiStatus.configured
            ? `AI Ready (${aiStatus.remaining_calls}/${aiStatus.limit_per_hour} left)`
            : "AI Not Configured"}
        </span>
      </section>

      {!loading && !aiStatus.configured && (
        <div className="alert alert-info" role="status">
          <strong>AI Not Configured:</strong> Live AI calls are disabled until you add{" "}
          <code>AI_API_KEY</code> (plus optional <code>AI_API_BASE_URL</code> and{" "}
          <code>AI_MODEL</code>) to <code>backend/.env</code> and restart the server. Deterministic
          ATS scoring, the improvement roadmap below, and the{" "}
          <Link to="/prompts">Prompt Library</Link> remain fully functional.
        </div>
      )}

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <section className="card">
          <div className="skeleton skeleton-title" />
          <div className="skeleton skeleton-box" />
        </section>
      ) : checks.length === 0 ? (
        <section className="card">
          <div className="empty-state">
            <p><strong>No resume checks saved yet.</strong></p>
            <p className="subtitle">
              Run a resume check first so AI Resume Coach can analyze your actual resume and job description.
            </p>
            <Link to="/check" className="btn btn-primary">Start New Check</Link>
          </div>
        </section>
      ) : (
        <>
          {/* Check selector + Resume Health Overview */}
          <section className="card">
            <div className="field form-spacing">
              <label htmlFor="coach-analysis-select">Active resume check</label>
              <select
                id="coach-analysis-select"
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
              >
                {checks.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.job_title || "Untitled Job"} — {c.file_name || "Pasted resume"} (
                    {typeof c.score === "number" ? `${c.score}/100` : "Not scored"})
                  </option>
                ))}
              </select>
            </div>

            <div className="stats-grid-4">
              <div className="metric-box">
                <span className="metric-label">Current Score</span>
                <span className="stat-value-sm">
                  {typeof detail?.score === "number" ? `${detail.score}/100` : "—"}
                </span>
              </div>
              <div className="metric-box">
                <span className="metric-label">Opportunities</span>
                <span className="stat-value-sm">{opportunitiesCount}</span>
              </div>
              <div className="metric-box">
                <span className="metric-label">Missing Skills</span>
                <span className="stat-value-sm">{missingReqCount}</span>
              </div>
              <div className="metric-box">
                <span className="metric-label">Missing Sections</span>
                <span className="stat-value-sm">{missingSecCount}</span>
              </div>
            </div>

            {aiStatus.configured && (
              <div style={{ marginTop: "0.85rem", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "0.65rem" }}>
                <p className="hint" style={{ margin: 0 }}>
                  Provider: <strong>{aiStatus.provider || "openai-compatible"}</strong> &middot; Model:{" "}
                  <code>{aiStatus.model}</code> &middot; Tokens used this hour:{" "}
                  <strong>{aiStatus.tokens_used_last_hour}</strong>
                </p>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={testingConn || aiStatus.remaining_calls <= 0}
                  onClick={testConnection}
                >
                  {testingConn ? "Testing connection..." : "Test AI Connection"}
                </button>
              </div>
            )}

            {connResult && (
              <div
                className={`alert ${connResult.ok ? "alert-info" : "alert-error"}`}
                role="status"
                style={{ marginTop: "0.75rem" }}
              >
                {connResult.message}
              </div>
            )}
          </section>

          {/* Privacy Disclosure & 6 AI Coach Modules */}
          <section className="card">
            <div className="section-head">
              <h2>Start Improving</h2>
              <span className="status-badge badge-indigo">6 modules</span>
            </div>

            <label className="consent-row" style={{ marginBottom: "1rem" }}>
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
              />
              <span>
                <strong>AI Privacy Disclosure:</strong> I understand my resume and job description
                text may be sent to the configured external AI provider to generate suggestions. I
                will avoid submitting unnecessary sensitive personal data and will review AI output
                for accuracy. Passwords, tokens, and unrelated profile details are never sent.
              </span>
            </label>

            <div className="coach-modules-grid">
              {COACH_MODULES.map((mod) => (
                <div className="coach-module-card" key={mod.key}>
                  <h3>{mod.label}</h3>
                  <p className="hint" style={{ margin: "0 0 0.75rem", flex: 1 }}>{mod.desc}</p>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={
                      !aiStatus.configured ||
                      Boolean(busyModule) ||
                      aiStatus.remaining_calls <= 0
                    }
                    onClick={() => runModule(mod)}
                  >
                    {busyModule === mod.key ? "Generating..." : "Run Coach"}
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Deterministic Improvement Roadmap Checklist */}
          <section className="card">
            <div className="section-head">
              <h2>Resume Improvement Roadmap</h2>
              <span className="status-badge status-ok">
                {Object.values(completedRoadmapIds).filter(Boolean).length}/
                {deterministicRoadmap.length} completed
              </span>
            </div>
            <div className="roadmap-list">
              {deterministicRoadmap.map((step) => {
                const done = Boolean(completedRoadmapIds[step.id]);
                return (
                  <label className={`roadmap-item${done ? " done" : ""}`} key={step.id}>
                    <input
                      type="checkbox"
                      checked={done}
                      onChange={() =>
                        setCompletedRoadmapIds((prev) => ({
                          ...prev,
                          [step.id]: !prev[step.id],
                        }))
                      }
                    />
                    <div>
                      <span className="status-badge badge-indigo" style={{ marginRight: "0.5rem" }}>
                        {step.priority}
                      </span>
                      <span>{step.text}</span>
                    </div>
                  </label>
                );
              })}
            </div>
          </section>

          {/* Accepted Improvements Draft Builder (never overwrites original resume) */}
          {acceptedItems.length > 0 && (
            <section className="card">
              <div className="section-head">
                <h2>Accepted Draft Snippets ({acceptedItems.length})</h2>
                <div className="actions-inline">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={rescoring || !detail}
                    onClick={rescoreDraft}
                  >
                    {rescoring ? "Re-scoring..." : "Re-score Draft"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => copyText(acceptedDraftText, "accepted draft snippets")}
                  >
                    <IconCopy size={14} /> Copy Draft
                  </button>
                </div>
              </div>
              <p className="hint" style={{ marginTop: 0 }}>
                Accepting a suggestion never overwrites your original saved resume. Click{" "}
                <strong>Re-score Draft</strong> to save a new ATS check using the deterministic
                engine, or copy these snippets into your own resume file.
              </p>
              <textarea className="prompt-box" rows={6} value={acceptedDraftText} readOnly />
            </section>
          )}

          {/* AI Improvement History & Interactive Before/After Editor */}
          <section className="card">
            <div className="section-head">
              <h2>AI Improvement History</h2>
              <div className="actions-inline">
                {["all", "pending", "accepted", "rejected"].map((f) => (
                  <button
                    key={f}
                    type="button"
                    className={`btn btn-sm ${
                      historyFilter === f ? "btn-primary" : "btn-secondary"
                    }`}
                    onClick={() => setHistoryFilter(f)}
                  >
                    {f[0].toUpperCase() + f.slice(1)}
                  </button>
                ))}
              </div>
            </div>

            {filteredHistory.length === 0 ? (
              <div className="empty-state">
                <p className="subtitle">No AI suggestions in this view yet.</p>
              </div>
            ) : (
              <div className="corrections-stack">
                {filteredHistory.map((item) => {
                  const mod = COACH_MODULES.find((m) => m.type === item.improvement_type);
                  return (
                    <div className="correction-block" key={item.id}>
                      <div className="section-head" style={{ marginBottom: "0.5rem" }}>
                        <div className="actions-inline">
                          <span className="status-badge badge-indigo">
                            {MODULE_LABELS[item.improvement_type] || item.improvement_type}
                          </span>
                          <span
                            className={`status-badge ${
                              item.status === "accepted"
                                ? "status-ok"
                                : item.status === "rejected"
                                ? "status-error"
                                : "status-checking"
                            }`}
                          >
                            {item.status}
                          </span>
                          <span className="hint">{formatDate(item.created_at)}</span>
                        </div>

                        <div className="actions-inline">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => copyText(item.suggested_text, "suggested text")}
                          >
                            <IconCopy size={14} /> Copy
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => updateStatus(item.id, "accepted")}
                          >
                            <IconCheck size={14} /> Accept
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => updateStatus(item.id, "rejected")}
                          >
                            Reject
                          </button>
                          {mod && aiStatus.configured && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={Boolean(busyModule)}
                              onClick={() => runModule(mod)}
                            >
                              Regenerate
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn-danger btn-sm"
                            onClick={() => setDeleteTarget(item)}
                          >
                            Delete
                          </button>
                        </div>
                      </div>

                      {item.unsupported_warning && (
                        <div className="alert alert-error" style={{ margin: "0 0 0.5rem" }}>
                          <strong>Check numbers carefully:</strong> This suggestion contains a
                          number or percentage that was not found in your original resume. Verify it
                          is 100% true before using it.
                        </div>
                      )}

                      <div className="compare-grid" style={{ marginTop: 0 }}>
                        <div className="compare-card before">
                          <span className="compare-label">Before</span>
                          <DiffText
                            before={item.original_text}
                            after={item.suggested_text}
                            mode="before"
                          />
                        </div>
                        <div className="compare-card after">
                          <span className="compare-label">After</span>
                          <DiffText
                            before={item.original_text}
                            after={item.suggested_text}
                            mode="after"
                          />
                        </div>
                      </div>

                      {item.explanation && (
                        <p className="hint" style={{ margin: "0.45rem 0 0" }}>
                          <strong>Explanation:</strong> {item.explanation}
                        </p>
                      )}
                      {item.missing_info_note && (
                        <p className="hint" style={{ margin: "0.25rem 0 0", color: "#b45309" }}>
                          <strong>Info requested from you:</strong> {item.missing_info_note}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete AI suggestion?"
        message="This removes the selected suggestion from your AI improvement history. Your saved resume is not affected."
        confirmLabel="Delete"
        busy={deleting}
        onConfirm={confirmDeleteHistory}
        onCancel={() => !deleting && setDeleteTarget(null)}
      />

      <CoachAssistant
        resumeId={detail?.resume_id || null}
        analysisId={detail?.id || null}
        fileName={detail?.file_name}
        jobTitle={detail?.job_title}
      />
    </AppShell>
  );
}
