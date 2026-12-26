import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import AppShell from "../components/AppShell.jsx";
import ConfirmModal from "../components/ConfirmModal.jsx";
import { IconSpark } from "../components/Icons.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { apiRequest, formatDate, friendlyError } from "../lib/api.js";

const EMPTY_CONTENT = {
  full_name: "",
  email: "",
  phone: "",
  location: "",
  links: "",
  target_role: "",
  summary: "",
  skills: "",
  education: "",
  projects: "",
  experience: "",
  certifications: "",
};

function draftToPlainText(c) {
  const parts = [];
  parts.push(c.full_name || "");
  parts.push([c.email, c.phone, c.location, c.links].filter(Boolean).join(" | "));
  if (c.summary) parts.push(`\nSUMMARY\n${c.summary}`);
  if (c.skills) parts.push(`\nSKILLS\n${c.skills}`);
  if (c.education) parts.push(`\nEDUCATION\n${c.education}`);
  if (c.projects) parts.push(`\nPROJECTS\n${c.projects}`);
  if (c.experience) parts.push(`\nEXPERIENCE\n${c.experience}`);
  if (c.certifications) parts.push(`\nCERTIFICATIONS\n${c.certifications}`);
  return parts.filter(Boolean).join("\n").trim();
}

export default function BuilderPage() {
  const { token, user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [drafts, setDrafts] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [title, setTitle] = useState("My Resume Draft");
  const [template, setTemplate] = useState("classic");
  const [content, setContent] = useState({
    ...EMPTY_CONTENT,
    email: user?.email || "",
  });

  const [consent, setConsent] = useState(false);
  const [polishing, setPolishing] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [error, setError] = useState("");

  const loadDrafts = useCallback(async () => {
    const res = await apiRequest("/api/builder/drafts", { token });
    if (res.ok && Array.isArray(res.data)) setDrafts(res.data);
  }, [token]);

  useEffect(() => {
    loadDrafts();
  }, [loadDrafts]);

  const setField = (key, val) => setContent((prev) => ({ ...prev, [key]: val }));

  const saveDraft = async () => {
    setError("");
    if (!title.trim()) {
      setError("Please enter a draft title.");
      return;
    }
    setSaving(true);
    try {
      const path = activeId
        ? `/api/builder/drafts/${encodeURIComponent(activeId)}`
        : "/api/builder/drafts";
      const res = await apiRequest(path, {
        method: activeId ? "PUT" : "POST",
        token,
        body: { title: title.trim(), template, content },
      });
      if (!res.ok) {
        setError(friendlyError(res.data?.error, "Could not save draft."));
        return;
      }
      setActiveId(res.data.id);
      showToast("Resume draft saved!", "success");
      loadDrafts();
    } finally {
      setSaving(false);
    }
  };

  const loadDraft = (d) => {
    setActiveId(d.id);
    setTitle(d.title);
    setTemplate(d.template || "classic");
    setContent({ ...EMPTY_CONTENT, ...(d.content || {}) });
    setError("");
  };

  const startNew = () => {
    setActiveId(null);
    setTitle("My Resume Draft");
    setTemplate("classic");
    setContent({ ...EMPTY_CONTENT, email: user?.email || "" });
    setError("");
  };

  const deleteDraft = async () => {
    if (!deleteTarget) return;
    const res = await apiRequest(`/api/builder/drafts/${encodeURIComponent(deleteTarget.id)}`, {
      method: "DELETE",
      token,
    });
    if (res.ok) {
      if (activeId === deleteTarget.id) startNew();
      showToast("Draft deleted.", "success");
      loadDrafts();
    }
    setDeleteTarget(null);
  };

  const polishField = async (kind, fieldKey) => {
    setError("");
    if (!consent) {
      setError("Check the AI disclosure box before polishing text with Groq.");
      return;
    }
    const text = (content[fieldKey] || "").trim();
    if (!text) {
      setError(`Write your ${kind} first so AI can improve your real wording.`);
      return;
    }
    setPolishing(kind);
    try {
      const res = await apiRequest("/api/builder/ai-polish", {
        method: "POST",
        token,
        body: { kind, text, target_role: content.target_role, consent: true },
      });
      if (!res.ok) {
        setError(friendlyError(res.data?.error, "AI polish failed."));
        return;
      }
      setField(fieldKey, res.data.polished);
      showToast(res.data.note || "Improved wording!", "success");
    } finally {
      setPolishing("");
    }
  };

  const scoreDraft = async () => {
    const plain = draftToPlainText(content);
    if (!plain) {
      setError("Fill in your resume content before checking ATS score.");
      return;
    }
    try {
      await navigator.clipboard.writeText(plain);
      showToast("Draft text copied — paste it into Resume Checker!", "success");
    } catch {
      // ignore clipboard restriction
    }
    navigate("/check");
  };

  return (
    <AppShell>
      <header className="page-head no-print">
        <div>
          <h1>AI Resume Builder</h1>
          <p className="subtitle">
            Build an ATS-friendly resume from scratch with 3 templates, live preview, AI polish, and PDF export.
          </p>
        </div>
        <div className="actions-inline">
          <button type="button" className="btn btn-secondary btn-sm" onClick={startNew}>
            New Draft
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={scoreDraft}>
            Copy &amp; Check Score
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
            Export PDF
          </button>
        </div>
      </header>

      {error && (
        <div className="alert alert-error no-print" role="alert">
          {error}
        </div>
      )}

      {/* Saved Drafts Bar */}
      {drafts.length > 0 && (
        <section className="card no-print">
          <div className="section-head">
            <h2>Saved Drafts ({drafts.length})</h2>
          </div>
          <div className="tag-list">
            {drafts.map((d) => (
              <div key={d.id} className="draft-chip">
                <button
                  type="button"
                  className={`btn btn-sm ${activeId === d.id ? "btn-primary" : "btn-secondary"}`}
                  onClick={() => loadDraft(d)}
                  title={`Updated ${formatDate(d.updated_at)}`}
                >
                  {d.title} ({d.template})
                </button>
                <button
                  type="button"
                  className="btn-danger-outline btn-sm"
                  aria-label={`Delete ${d.title}`}
                  onClick={() => setDeleteTarget(d)}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="builder-split">
        {/* Left: Form Editor */}
        <section className="card no-print">
          <div className="section-head">
            <h2>Resume Details</h2>
            <div className="actions-inline" style={{ flexWrap: "nowrap" }}>
              <select
                aria-label="Template"
                value={template}
                style={{ width: "auto", minWidth: "145px" }}
                onChange={(e) => setTemplate(e.target.value)}
              >
                <option value="classic">Classic ATS</option>
                <option value="modern">Modern Indigo</option>
                <option value="compact">Compact Teal</option>
              </select>
              <button type="button" className="btn btn-primary btn-sm" style={{ whiteSpace: "nowrap" }} disabled={saving} onClick={saveDraft}>
                {saving ? "Saving..." : "Save Draft"}
              </button>
            </div>
          </div>

          <div className="input-grid" style={{ marginBottom: "0.75rem" }}>
            <div className="field">
              <label htmlFor="rb-title">Draft Title</label>
              <input id="rb-title" value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="rb-role">Target Role</label>
              <input
                id="rb-role"
                placeholder="e.g., Backend Developer Intern"
                value={content.target_role}
                onChange={(e) => setField("target_role", e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="rb-name">Full Name</label>
              <input id="rb-name" value={content.full_name} onChange={(e) => setField("full_name", e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="rb-email">Email</label>
              <input id="rb-email" value={content.email} onChange={(e) => setField("email", e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="rb-phone">Phone</label>
              <input id="rb-phone" value={content.phone} onChange={(e) => setField("phone", e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="rb-links">LinkedIn / GitHub</label>
              <input
                id="rb-links"
                placeholder="github.com/you | linkedin.com/in/you"
                value={content.links}
                onChange={(e) => setField("links", e.target.value)}
              />
            </div>
          </div>

          <label className="consent-row" style={{ marginBottom: "0.75rem" }}>
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span className="hint">
              Allow sending text below to Groq AI when I click Polish (never invents skills or metrics).
            </span>
          </label>

          <div className="field form-spacing">
            <div className="section-head" style={{ marginBottom: "0.25rem" }}>
              <label htmlFor="rb-summary">Professional Summary</label>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={Boolean(polishing)}
                onClick={() => polishField("summary", "summary")}
              >
                <IconSpark size={14} /> {polishing === "summary" ? "Polishing..." : "AI Polish"}
              </button>
            </div>
            <textarea
              id="rb-summary"
              rows={3}
              placeholder="Write 2–3 lines about your background and goals..."
              value={content.summary}
              onChange={(e) => setField("summary", e.target.value)}
            />
          </div>

          <div className="field form-spacing">
            <label htmlFor="rb-skills">Technical Skills</label>
            <textarea
              id="rb-skills"
              rows={2}
              placeholder="Rust, Python, React, SQL, PostgreSQL, Docker, Git"
              value={content.skills}
              onChange={(e) => setField("skills", e.target.value)}
            />
          </div>

          <div className="field form-spacing">
            <label htmlFor="rb-edu">Education</label>
            <textarea
              id="rb-edu"
              rows={2}
              placeholder="B.Tech Computer Science — College Name (2023–2027) | CGPA: ..."
              value={content.education}
              onChange={(e) => setField("education", e.target.value)}
            />
          </div>

          <div className="field form-spacing">
            <div className="section-head" style={{ marginBottom: "0.25rem" }}>
              <label htmlFor="rb-projects">Projects</label>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={Boolean(polishing)}
                onClick={() => polishField("project", "projects")}
              >
                <IconSpark size={14} /> {polishing === "project" ? "Polishing..." : "AI Polish"}
              </button>
            </div>
            <textarea
              id="rb-projects"
              rows={5}
              placeholder="Project Name — Tech stack\n- What you built and why it mattered"
              value={content.projects}
              onChange={(e) => setField("projects", e.target.value)}
            />
          </div>

          <div className="field form-spacing">
            <label htmlFor="rb-exp">Experience / Internships (optional)</label>
            <textarea
              id="rb-exp"
              rows={4}
              placeholder="Role — Company (Dates)\n- Key contribution"
              value={content.experience}
              onChange={(e) => setField("experience", e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="rb-certs">Certifications (optional)</label>
            <textarea
              id="rb-certs"
              rows={2}
              placeholder="Certification Name — Issuer (Year)"
              value={content.certifications}
              onChange={(e) => setField("certifications", e.target.value)}
            />
          </div>
        </section>

        {/* Right: Live Printable Preview */}
        <section className={`card resume-paper tpl-${template}`}>
          <div className="paper-header">
            <h2>{content.full_name || "Your Full Name"}</h2>
            {content.target_role && <p className="paper-role">{content.target_role}</p>}
            <p className="paper-contact">
              {[content.email, content.phone, content.location, content.links]
                .filter(Boolean)
                .join("  •  ") || "email@example.com • phone • github.com/username"}
            </p>
          </div>

          {content.summary && (
            <div className="paper-section">
              <h3>Professional Summary</h3>
              <p className="paper-text">{content.summary}</p>
            </div>
          )}
          {content.skills && (
            <div className="paper-section">
              <h3>Technical Skills</h3>
              <p className="paper-text">{content.skills}</p>
            </div>
          )}
          {content.education && (
            <div className="paper-section">
              <h3>Education</h3>
              <p className="paper-text">{content.education}</p>
            </div>
          )}
          {content.projects && (
            <div className="paper-section">
              <h3>Projects</h3>
              <p className="paper-text">{content.projects}</p>
            </div>
          )}
          {content.experience && (
            <div className="paper-section">
              <h3>Experience</h3>
              <p className="paper-text">{content.experience}</p>
            </div>
          )}
          {content.certifications && (
            <div className="paper-section">
              <h3>Certifications</h3>
              <p className="paper-text">{content.certifications}</p>
            </div>
          )}
        </section>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete resume draft?"
        message={`Permanently delete "${deleteTarget?.title}"?`}
        confirmLabel="Delete"
        onConfirm={deleteDraft}
        onCancel={() => setDeleteTarget(null)}
      />
    </AppShell>
  );
}
