import { useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { apiRequest, friendlyError } from "../lib/api.js";

const SUGGESTED_QUESTIONS = [
  "Improve my professional summary.",
  "How can I improve my projects?",
  "What keywords am I missing?",
  "Tailor my resume for this job.",
  "Explain my ATS score.",
  "How can I improve my experience section?",
];

/**
 * Conversational coach for one saved resume. The backend answers from the resume text and the
 * selected ATS analysis; it never invents achievements. Questions and answers are saved per resume.
 */
export default function CoachAssistant({ resumeId, analysisId, fileName, jobTitle }) {
  const { token } = useAuth();
  const { showToast } = useToast();
  const [messages, setMessages] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [question, setQuestion] = useState("");
  const [sending, setSending] = useState(false);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef(null);

  // Load the saved conversation whenever the selected resume changes.
  useEffect(() => {
    setError("");
    if (!resumeId) {
      setMessages([]);
      return undefined;
    }
    let cancelled = false;
    setLoadingHistory(true);
    apiRequest(`/api/coach/messages?resume_id=${encodeURIComponent(resumeId)}`, { token })
      .then((res) => {
        if (!cancelled) setMessages(res.ok && Array.isArray(res.data) ? res.data : []);
      })
      .catch(() => {
        if (!cancelled) setMessages([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingHistory(false);
      });
    return () => {
      cancelled = true;
    };
  }, [resumeId, token]);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ behavior: "smooth", block: "end" });
  }, [messages, sending]);

  const send = async (text) => {
    const q = (text ?? question).trim();
    setError("");
    if (!resumeId) {
      setError("Choose a saved check above first, so the coach knows which resume to review.");
      return;
    }
    if (!consent) {
      setError("Check the AI disclosure box before sending your resume text to the AI service.");
      return;
    }
    if (!q) {
      setError("Type a question first.");
      return;
    }

    setSending(true);
    try {
      const res = await apiRequest("/api/coach/chat", {
        method: "POST",
        token,
        body: {
          resume_id: resumeId,
          analysis_id: analysisId || null,
          question: q,
          consent: true,
        },
      });
      if (!res.ok) {
        setError(friendlyError(res.data?.error, "The coach could not answer. Please try again."));
        setQuestion(q);
        return;
      }
      const now = new Date().toISOString();
      setMessages((prev) => [
        ...prev,
        { id: `local-q-${Date.now()}`, role: "user", content: q, created_at: now },
        {
          id: `local-a-${Date.now()}`,
          role: "assistant",
          content: res.data.answer,
          created_at: now,
          sources: Array.isArray(res.data.sources) ? res.data.sources : [],
        },
      ]);
      setQuestion("");
    } catch (err) {
      setError(friendlyError(err?.message, "Could not reach the server. Please try again."));
      setQuestion(q);
    } finally {
      setSending(false);
    }
  };

  const clearConversation = async () => {
    if (!resumeId) return;
    const res = await apiRequest(`/api/coach/messages?resume_id=${encodeURIComponent(resumeId)}`, {
      method: "DELETE",
      token,
    });
    if (res.ok) {
      setMessages([]);
      showToast("Conversation cleared.", "success");
    } else {
      setError(friendlyError(res.data?.error, "Could not clear the conversation."));
    }
  };

  const disabled = !resumeId || sending;

  return (
    <section className="card" style={{ marginTop: "1.25rem" }}>
      <div className="section-head">
        <h2>AI Resume Coach Assistant</h2>
        <span className="status-badge badge-indigo">Uses your saved check</span>
      </div>

      {resumeId ? (
        <p className="hint">
          Reviewing <strong>{fileName || "your resume"}</strong>
          {jobTitle ? (
            <>
              {" "}
              for <strong>{jobTitle}</strong>
            </>
          ) : null}
          {analysisId ? "." : ". No saved check is selected, so answers use the resume text only."}
        </p>
      ) : (
        <p className="hint">Select a saved check above to start a conversation about that resume.</p>
      )}

      <div className="tag-list" style={{ margin: "0.5rem 0" }}>
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={disabled}
            onClick={() => send(q)}
          >
            {q}
          </button>
        ))}
      </div>

      <div
        role="log"
        aria-live="polite"
        aria-label="Coach conversation"
        style={{ maxHeight: "24rem", overflowY: "auto", display: "grid", gap: "0.6rem", padding: "0.25rem 0" }}
      >
        {loadingHistory && <div className="skeleton skeleton-line" />}
        {!loadingHistory && resumeId && messages.length === 0 && (
          <p className="hint">No messages yet. Ask a question or pick a suggestion above.</p>
        )}
        {messages.map((m) => (
          <div
            key={m.id}
            style={{
              justifySelf: m.role === "user" ? "end" : "start",
              maxWidth: "88%",
              border: "1px solid var(--line, #e2e8f0)",
              borderRadius: "0.6rem",
              padding: "0.55rem 0.75rem",
              background: m.role === "user" ? "var(--surface-2, #eef2ff)" : "var(--surface, #ffffff)",
            }}
          >
            <p className="hint" style={{ margin: 0, fontWeight: 600 }}>
              {m.role === "assistant" ? "Coach" : "You"}
            </p>
            {/* Plain text only: AI output is never rendered as HTML. */}
            <p style={{ margin: "0.2rem 0 0", whiteSpace: "pre-wrap" }}>{m.content}</p>
            {/* Sources are only known for answers received in this session, not for reloaded history. */}
            {m.role === "assistant" && Array.isArray(m.sources) && (
              <p className="hint" style={{ margin: "0.35rem 0 0" }}>
                {Array.isArray(m.sources) && m.sources.length > 0
                  ? `Sources: ${m.sources.map((s) => `[${s.id}] ${s.title}`).join(" • ")}`
                  : "General guidance. No matching ATS knowledge was found for this question."}
              </p>
            )}
          </div>
        ))}
        {sending && <p className="hint">Coach is reading your resume…</p>}
        <div ref={endRef} />
      </div>

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginTop: "0.5rem" }}>
          {error}
        </div>
      )}

      <label className="consent-row" style={{ margin: "0.6rem 0" }}>
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span className="hint">
          I agree to send my resume text, job description and ATS results to the configured AI service to answer my
          questions. Passwords and tokens are never sent.
        </span>
      </label>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
        style={{ display: "grid", gap: "0.5rem" }}
      >
        <label htmlFor="coach-question" className="hint">
          Ask the coach
        </label>
        <textarea
          id="coach-question"
          rows={2}
          maxLength={1000}
          placeholder="e.g., How can I make my project section stronger without inventing results?"
          value={question}
          disabled={disabled}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <div className="actions">
          <button type="submit" className="btn btn-primary btn-sm" disabled={disabled || !question.trim()}>
            {sending ? "Sending..." : "Send question"}
          </button>
          {messages.length > 0 && (
            <button type="button" className="btn-danger-outline btn-sm" onClick={clearConversation}>
              Clear conversation
            </button>
          )}
        </div>
      </form>

      <p className="hint" style={{ marginTop: "0.6rem" }}>
        Coach answers are AI suggestions. Check every fact before you use it. Your questions and answers are saved for
        this resume; the resume text is not stored with them.
      </p>
    </section>
  );
}
