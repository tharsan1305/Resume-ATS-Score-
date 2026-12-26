import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import AppShell from "../components/AppShell.jsx";
import ConfirmModal from "../components/ConfirmModal.jsx";
import { IconCopy, IconSpark } from "../components/Icons.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { apiRequest, formatDate, friendlyError } from "../lib/api.js";
import { buildPromptsForAnalysis } from "./PromptsPage.jsx";

function TagList({ items, tagClass, emptyMessage }) {
  if (!Array.isArray(items) || items.length === 0) {
    return <span className="tag-empty">{emptyMessage}</span>;
  }
  return (
    <div className="tag-list">
      {items.map((item, idx) => (
        <span className={`tag ${tagClass}`} key={`${String(item)}-${idx}`}>
          {String(item)}
        </span>
      ))}
    </div>
  );
}

function ScoreRing({ score }) {
  const hasScore = typeof score === "number";
  const clamped = hasScore ? Math.max(0, Math.min(100, score)) : 0;
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clamped / 100);

  return (
    <div
      className="score-ring-wrap"
      aria-label={hasScore ? `Score ${clamped} out of 100` : "Not scored yet"}
    >
      <svg className="score-ring" viewBox="0 0 132 132" aria-hidden="true">
        <defs>
          <linearGradient id="scoreRingGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#4F46E5" />
            <stop offset="100%" stopColor="#0D9488" />
          </linearGradient>
        </defs>
        <circle cx="66" cy="66" r={radius} stroke="#e2e8f0" strokeWidth="12" fill="none" />
        {hasScore && (
          <circle
            cx="66"
            cy="66"
            r={radius}
            stroke="url(#scoreRingGrad)"
            strokeWidth="12"
            fill="none"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
          />
        )}
      </svg>
      <div className="score-ring-center">
        <span className="score-ring-value">{hasScore ? clamped : "—"}</span>
        <span className="score-ring-label">{hasScore ? "out of 100" : "Not scored yet"}</span>
      </div>
    </div>
  );
}

function BreakdownBar({ label, value, max, colorClass }) {
  const hasVal = typeof value === "number";
  const pct = hasVal ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;

  return (
    <div>
      <div className="bar-row-head">
        <span>{label}</span>
        <span>
          {hasVal ? value : "—"} / {max}
        </span>
      </div>
      <div
        className="bar-track"
        role="progressbar"
        aria-valuenow={hasVal ? value : 0}
        aria-valuemin={0}
        aria-valuemax={max}
      >
        <div className={`bar-fill ${colorClass}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

const AI_ACTIONS = [
  { key: "improve-summary", label: "Improve Summary" },
  { key: "rewrite-projects", label: "Rewrite Projects" },
  { key: "fix-grammar", label: "Fix Grammar" },
  { key: "tailor-resume", label: "Tailor to Job" },
];

export default function ResultPage() {
  const { id: paramId } = useParams();
  const [searchParams] = useSearchParams();
  const analysisId = paramId || searchParams.get("id") || "";

  const { token, signOut } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [result, setResult] = useState(null);
  const [previous, setPrevious] = useState(null);
  const [loading, setLoading] = useState(Boolean(analysisId));
  const [error, setError] = useState("");

  const [aiStatus, setAiStatus] = useState({ configured: false, limit_per_hour: 10, remaining_calls: 0 });
  const [aiConsent, setAiConsent] = useState(false);
  const [aiBusy, setAiBusy] = useState("");
  const [aiError, setAiError] = useState("");
  const [corrections, setCorrections] = useState([]);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!analysisId) {
      setLoading(false);
      setResult(null);
      return;
    }

    let active = true;
    setLoading(true);
    setError("");

    Promise.all([
      apiRequest(`/api/analyses/${encodeURIComponent(analysisId)}`, { token }),
      apiRequest("/api/ai/status", { token }),
    ])
      .then(async ([analysisRes, statusRes]) => {
        if (!active) return;
        if (analysisRes.status === 401) {
          await signOut();
          navigate("/login", { replace: true });
          return;
        }
        if (!analysisRes.ok) {
          setError(friendlyError(analysisRes.data?.error, "Could not load this saved check."));
          setResult(null);
          return;
        }
        const data = analysisRes.data;
        setResult(data);
        setPrevious(data.previous_analysis || null);
        setCorrections(Array.isArray(data.corrections) ? data.corrections : []);

        if (statusRes.ok && statusRes.data) {
          setAiStatus(statusRes.data);
        }
      })
      .catch((err) => {
        if (active) setError(friendlyError(err?.message, "Could not load this check."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [analysisId, token, signOut, navigate]);

  const prompts = useMemo(() => (result ? buildPromptsForAnalysis(result) : []), [result]);

  const copyText = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Copied ${label}.`, "success");
    } catch {
      showToast("Could not copy automatically. Select the text and press Ctrl+C.", "error");
    }
  };

  const runAi = async (actionKey, label) => {
    setAiError("");
    if (!aiConsent) {
      setAiError(
        "Please check the disclosure box confirming your resume text may be sent to the AI service."
      );
      return;
    }
    setAiBusy(actionKey);
    try {
      const res = await apiRequest(`/api/ai/${actionKey}`, {
        method: "POST",
        token,
        body: {
          analysis_id: result.id,
          consent: true,
        },
      });
      if (!res.ok) {
        setAiError(friendlyError(res.data?.error, "AI suggestion request failed."));
        return;
      }
      const newItems = Array.isArray(res.data?.items) ? res.data.items : [];
      setCorrections((prev) => [...prev, ...newItems]);
      setAiStatus((prev) => ({
        ...prev,
        remaining_calls:
          typeof res.data?.remaining_calls === "number"
            ? res.data.remaining_calls
            : prev.remaining_calls,
      }));
      showToast(`Generated ${newItems.length} "${label}" suggestion(s).`, "success");
    } catch (err) {
      setAiError(friendlyError(err?.message, "Could not reach the AI endpoint."));
    } finally {
      setAiBusy("");
    }
  };

  const handleDelete = async () => {
    if (!result?.id) return;
    setDeleting(true);
    try {
      const res = await apiRequest(`/api/analyses/${encodeURIComponent(result.id)}`, {
        method: "DELETE",
        token,
      });
      if (!res.ok) {
        showToast(friendlyError(res.data?.error, "Could not delete this check."), "error");
        setDeleting(false);
        return;
      }
      showToast("Check deleted.", "success");
      navigate("/dashboard", { replace: true });
    } catch (err) {
      showToast(friendlyError(err?.message, "Network error while deleting check."), "error");
      setDeleting(false);
    }
  };

  const breakdown = result?.breakdown || null;
  const details = breakdown?.details || null;
  const kwAnalysis = details?.keyword_analysis || null;
  const categories = Array.isArray(details?.categories) ? details.categories : [];
  const sectionAnalysis = details?.section_analysis || null;
  const suggestions = Array.isArray(result?.suggestions) ? result.suggestions : [];

  const matchedEvidence = kwAnalysis
    ? [
        ...(kwAnalysis.matched_required || []),
        ...(kwAnalysis.matched_preferred || []),
        ...(kwAnalysis.partially_matched || []),
      ]
    : [];

  const scoreDelta =
    typeof result?.score === "number" && typeof previous?.score === "number"
      ? result.score - previous.score
      : null;

  return (
    <AppShell>
      <header className="page-head">
        <div>
          <h1>{result?.job_title || "ATS Score Result"}</h1>
          {result && (result.job_company || result.job_location || result.job_url) && (
            <p className="hint" style={{ margin: "0.25rem 0 0" }}>
              {[result.job_company, result.job_location].filter(Boolean).join(" • ")}
              {result.job_url && /^https?:\/\//i.test(result.job_url) && (
                <>
                  {(result.job_company || result.job_location) && " • "}
                  <a href={result.job_url} target="_blank" rel="noopener noreferrer">
                    View job posting
                  </a>
                </>
              )}
            </p>
          )}
          <p className="subtitle">
            {result
              ? [result.file_name || "Pasted resume", formatDate(result.created_at)]
                  .filter(Boolean)
                  .join(" • ")
              : "Estimated ATS analysis saved in your account."}
          </p>
        </div>
        <div className="actions-inline">
          <Link to="/check" className="btn btn-secondary">
            Run another check
          </Link>
          {result && analysisId && (
            <Link to={`/coach?analysis=${encodeURIComponent(analysisId)}`} className="btn btn-secondary">
              Improve with AI Coach
            </Link>
          )}
          <Link to="/builder" className="btn btn-secondary">
            Edit in Builder
          </Link>
          {result && (
            <button type="button" className="btn-danger" onClick={() => setConfirmOpen(true)}>
              Delete
            </button>
          )}
        </div>
      </header>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      {loading && (
        <section className="card">
          <div className="skeleton skeleton-title" />
          <div className="skeleton skeleton-box" />
        </section>
      )}

      {!loading && !result && (
        <section className="card">
          <div className="empty-state">
            <p>
              <strong>No result to display yet.</strong>
            </p>
            <p className="subtitle">Run a resume check or pick a past check from your Dashboard.</p>
            <Link to="/check" className="btn btn-primary">
              Go to New Check
            </Link>
          </div>
        </section>
      )}

      {!loading && result && (
        <>
          {/* Score ring + breakdown bars */}
          <section className="card">
            <div className="section-head">
              <h2>Estimated ATS Score</h2>
              <span className="status-badge badge-indigo">Estimate — not an employer ATS</span>
            </div>

            <div className="score-overview">
              <ScoreRing score={result.score} />

              <div className="bars-column">
                <BreakdownBar
                  label="Keywords & Skills"
                  value={breakdown?.keywords}
                  max={50}
                  colorClass="fill-indigo"
                />
                <BreakdownBar
                  label="Experience & Projects"
                  value={breakdown?.experience_and_projects}
                  max={25}
                  colorClass="fill-teal"
                />
                <BreakdownBar
                  label="Required Sections"
                  value={breakdown?.sections}
                  max={15}
                  colorClass="fill-amber"
                />
                <BreakdownBar
                  label="Wording & Formatting"
                  value={breakdown?.wording_and_formatting}
                  max={10}
                  colorClass="fill-indigo"
                />
              </div>
            </div>

            {kwAnalysis ? (
              <>
                <div className="results-group">
                  <h3>Matched Required Skills</h3>
                  <TagList
                    items={(kwAnalysis.matched_required || []).map((m) => m.skill)}
                    tagClass="tag-matched"
                    emptyMessage="No required skills matched with full project/experience context."
                  />
                </div>
                <div className="results-group">
                  <h3>Matched Preferred Skills</h3>
                  <TagList
                    items={(kwAnalysis.matched_preferred || []).map((m) => m.skill)}
                    tagClass="tag-matched"
                    emptyMessage="No preferred skills matched."
                  />
                </div>
                <div className="results-group">
                  <h3>Partially Matched (Skills-only or partial phrase)</h3>
                  <TagList
                    items={(kwAnalysis.partially_matched || []).map((m) => m.skill)}
                    tagClass="tag-section"
                    emptyMessage="No partial matches."
                  />
                </div>
                <div className="results-group">
                  <h3>Missing Required Skills</h3>
                  <TagList
                    items={(kwAnalysis.missing_required || []).map((m) => m.skill)}
                    tagClass="tag-missing"
                    emptyMessage="No missing required skills!"
                  />
                </div>
                <div className="results-group">
                  <h3>Missing Preferred Skills</h3>
                  <TagList
                    items={(kwAnalysis.missing_preferred || []).map((m) => m.skill)}
                    tagClass="tag-section"
                    emptyMessage="No missing preferred skills."
                  />
                </div>
              </>
            ) : (
              <>
                <div className="results-group">
                  <h3>Matched Keywords</h3>
                  <TagList
                    items={result.matched_keywords}
                    tagClass="tag-matched"
                    emptyMessage="No matching keywords found."
                  />
                </div>
                <div className="results-group">
                  <h3>Missing Keywords</h3>
                  <TagList
                    items={result.missing_keywords}
                    tagClass="tag-missing"
                    emptyMessage="No missing keywords!"
                  />
                </div>
              </>
            )}

            <div className="results-group">
              <h3>Missing Sections</h3>
              <TagList
                items={result.missing_sections}
                tagClass="tag-section"
                emptyMessage="All required sections detected!"
              />
            </div>

            {suggestions.length > 0 && (
              <div className="results-group">
                <h3>Improvement Recommendations</h3>
                <ul className="suggestions-list">
                  {suggestions.map((s, idx) => (
                    <li key={idx}>{String(s)}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* Explainable category scoring & reasons for lost points */}
          {categories.length > 0 && (
            <section className="card">
              <div className="section-head">
                <h2>Score Explanation</h2>
                <span className="status-badge badge-indigo">Transparent formula</span>
              </div>
              <div className="explain-grid">
                {categories.map((cat) => (
                  <div className="explain-card" key={cat.name}>
                    <div className="section-head" style={{ marginBottom: "0.35rem" }}>
                      <strong>{cat.name}</strong>
                      <span className="status-badge badge-indigo">
                        {cat.earned} / {cat.max}
                      </span>
                    </div>
                    <p className="hint" style={{ margin: "0 0 0.5rem" }}>{cat.criteria}</p>
                    {Array.isArray(cat.lost_reasons) && cat.lost_reasons.length > 0 ? (
                      <ul className="suggestions-list">
                        {cat.lost_reasons.map((reason, idx) => (
                          <li key={idx}>{reason}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="hint" style={{ margin: 0, color: "#0f766e" }}>
                        Full criteria met for this category.
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Evidence table for matched & missing skills */}
          {matchedEvidence.length > 0 && (
            <section className="card">
              <div className="section-head">
                <h2>Skill Evidence &amp; Match Method</h2>
                <span className="status-badge status-ok">{matchedEvidence.length} matched</span>
              </div>
              <div className="table-scroll">
                <table className="evidence-table">
                  <thead>
                    <tr>
                      <th>Skill</th>
                      <th>Method</th>
                      <th>Section</th>
                      <th>Evidence in Resume</th>
                    </tr>
                  </thead>
                  <tbody>
                    {matchedEvidence.map((ev, idx) => (
                      <tr key={`${ev.skill}-${idx}`}>
                        <td>
                          <strong>{ev.skill}</strong>
                          <div className="hint">{ev.importance}</div>
                        </td>
                        <td>
                          <span
                            className={`status-badge ${
                              ev.partial
                                ? "status-checking"
                                : ev.method === "synonym"
                                ? "badge-indigo"
                                : "status-ok"
                            }`}
                          >
                            {ev.method}
                          </span>
                        </td>
                        <td>{ev.section}</td>
                        <td>
                          <div>{ev.evidence}</div>
                          {ev.partial && <div className="hint">{ev.note}</div>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Section detection details */}
          {sectionAnalysis && (
            <section className="card">
              <div className="section-head">
                <h2>Section Detection Details</h2>
                <span className="status-badge badge-indigo">Heading-aware</span>
              </div>
              <div className="section-detail-grid">
                {[...(sectionAnalysis.detected || []), ...(sectionAnalysis.optional_detected || [])].map(
                  (sec) => (
                    <div className="metric-box" key={sec.name}>
                      <span className="metric-label">{sec.name}</span>
                      <span className="profile-value" style={{ color: "#0f766e" }}>
                        Found ({sec.heading_found || "Heading"})
                      </span>
                    </div>
                  )
                )}
                {(sectionAnalysis.missing || []).map((sec) => (
                  <div className="metric-box" key={sec.name}>
                    <span className="metric-label">{sec.name}</span>
                    <span className="profile-value" style={{ color: "#b45309" }}>Missing</span>
                    <span className="hint">{sec.explanation}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Comparison with previous check */}
          <section className="card">
            <div className="section-head">
              <h2>Previous Check Comparison</h2>
              {scoreDelta !== null && (
                <span
                  className={`status-badge ${
                    scoreDelta > 0
                      ? "status-ok"
                      : scoreDelta < 0
                      ? "status-error"
                      : "badge-indigo"
                  }`}
                >
                  {scoreDelta > 0 ? `+${scoreDelta} pts` : scoreDelta < 0 ? `${scoreDelta} pts` : "No change"}
                </span>
              )}
            </div>
            {previous ? (
              <div className="compare-prev-row">
                <div>
                  <strong>{previous.job_title}</strong>
                  <p className="hint" style={{ margin: "0.2rem 0 0" }}>
                    Previous score: {typeof previous.score === "number" ? `${previous.score}/100` : "—"} •{" "}
                    {formatDate(previous.created_at)}
                  </p>
                </div>
                <Link
                  to={`/result/${encodeURIComponent(previous.id)}`}
                  className="btn btn-secondary btn-sm"
                >
                  View previous
                </Link>
              </div>
            ) : (
              <p className="subtitle">
                This is your first saved check — run another check later to compare score changes.
              </p>
            )}
          </section>

          {/* AI Corrections */}
          <section className="card">
            <div className="section-head">
              <h2>
                <IconSpark size={18} /> AI Resume Corrections
              </h2>
              <span
                className={`status-badge ${aiStatus.configured ? "status-ok" : "status-checking"}`}
              >
                {aiStatus.configured
                  ? `${aiStatus.remaining_calls}/${aiStatus.limit_per_hour} calls left this hour`
                  : "AI not configured"}
              </span>
            </div>

            {!aiStatus.configured && (
              <div className="alert alert-info">
                AI corrections are unavailable until <code>AI_API_KEY</code> is added in{" "}
                <code>backend/.env</code>. You can still use the 4 copyable prompts below with any
                AI assistant.
              </div>
            )}

            <label className="consent-row">
              <input
                type="checkbox"
                checked={aiConsent}
                onChange={(e) => setAiConsent(e.target.checked)}
              />
              <span>
                I understand my resume and job description text will be sent to the configured
                external AI service to generate suggestions (never logged or guaranteed to pass an
                ATS).
              </span>
            </label>

            <div className="actions">
              {AI_ACTIONS.map((a) => (
                <button
                  key={a.key}
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={!aiStatus.configured || Boolean(aiBusy) || aiStatus.remaining_calls <= 0}
                  onClick={() => runAi(a.key, a.label)}
                >
                  {aiBusy === a.key ? "Generating..." : a.label}
                </button>
              ))}
            </div>

            {aiError && (
              <div className="alert alert-error" role="alert">
                {aiError}
              </div>
            )}

            {corrections.length > 0 ? (
              <div className="corrections-stack">
                {corrections.map((item, idx) => (
                  <div className="correction-block" key={idx}>
                    <div className="section-head" style={{ marginBottom: "0.4rem" }}>
                      <span className="status-badge badge-indigo">
                        {String(item.action || "suggestion").replace(/_/g, " ")}
                      </span>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => copyText(String(item.after || ""), "improved text")}
                      >
                        <IconCopy size={14} /> Copy After
                      </button>
                    </div>
                    <div className="compare-grid" style={{ marginTop: 0 }}>
                      <div className="compare-card before">
                        <span className="compare-label">Before</span>
                        <p style={{ margin: 0 }}>{String(item.before || "")}</p>
                      </div>
                      <div className="compare-card after">
                        <span className="compare-label">After</span>
                        <p style={{ margin: 0 }}>{String(item.after || "")}</p>
                      </div>
                    </div>
                    {item.explanation && (
                      <p className="hint" style={{ margin: "0.45rem 0 0" }}>
                        <strong>Why:</strong> {String(item.explanation)}
                      </p>
                    )}
                    {item.missing_info_note && (
                      <p className="hint" style={{ margin: "0.25rem 0 0", color: "#b45309" }}>
                        <strong>Note:</strong> {String(item.missing_info_note)}
                      </p>
                    )}
                    {item.unsupported_warning && (
                      <p className="hint" style={{ margin: "0.25rem 0 0", color: "#b91c1c" }}>
                        <strong>Check carefully:</strong> This suggestion contains a number not found in your original resume — edit or remove it if it is not true.
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="hint" style={{ marginTop: "0.85rem" }}>
                No AI corrections saved for this check yet.
              </p>
            )}
          </section>

          {/* 4 Copyable Prompt buttons */}
          <section className="card">
            <div className="section-head">
              <h2>Copyable Improvement Prompts</h2>
              <Link to="/prompts" className="btn btn-secondary btn-sm">
                Open Prompt Library
              </Link>
            </div>
            <p className="hint" style={{ marginTop: 0 }}>
              One-click copy prompts built from this check&apos;s real resume and job description.
            </p>
            <div className="actions">
              {prompts.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => copyText(p.prompt, `"${p.title}" prompt`)}
                >
                  <IconCopy size={14} /> {p.title}
                </button>
              ))}
            </div>
          </section>
        </>
      )}

      <ConfirmModal
        open={confirmOpen}
        title="Delete saved check?"
        message="This will permanently delete this analysis along with its saved resume and job description."
        confirmLabel="Delete"
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => !deleting && setConfirmOpen(false)}
      />
    </AppShell>
  );
}
