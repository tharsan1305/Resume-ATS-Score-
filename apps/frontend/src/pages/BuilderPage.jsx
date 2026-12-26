import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import AppShell from "../components/AppShell.jsx";
import ConfirmModal from "../components/ConfirmModal.jsx";
import { IconSpark } from "../components/Icons.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { apiRequest, formatDate, friendlyError } from "../lib/api.js";
import { keywordNames } from "../lib/keywords.js";
import {
  SECTION_TITLES,
  TEMPLATE_SECTION_ORDER,
  DEFAULT_ORDER,
  isBuiltIn,
  fullSectionOrder,
  visibleSectionOrder,
} from "../lib/sectionLayout.js";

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

const CONTENT_KEYS = Object.keys(EMPTY_CONTENT);
const AUTOSAVE_DELAY_MS = 2000;
const MAX_CUSTOM_SECTIONS = 8;
const CUSTOM_TITLE_MAX = 60;
const CUSTOM_BODY_MAX = 4000;
const CUSTOM_SUGGESTIONS = ["Achievements", "Publications", "Professional links"];

/** Section layout stored inside the draft's content: hidden built-in sections, custom sections and order. */
function blankContent(email = "") {
  return { ...EMPTY_CONTENT, hidden_sections: [], custom_sections: [], section_order: [], email };
}

/** The five resume templates. Values are stored in resume_drafts.template. */
export const TEMPLATES = [
  { value: "classic", label: "Minimal ATS-friendly" },
  { value: "modern", label: "Modern professional" },
  { value: "compact", label: "Technical" },
  { value: "fresher", label: "Student / fresher" },
  { value: "experienced", label: "Experienced professional" },
];

/** Keeps only the known resume fields, in a fixed order, so snapshots compare reliably. */
function pickContent(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const out = {};
  for (const key of CONTENT_KEYS) {
    out[key] = typeof src[key] === "string" ? src[key] : "";
  }
  out.hidden_sections = Array.isArray(src.hidden_sections)
    ? src.hidden_sections.filter((k) => typeof k === "string" && isBuiltIn(k)).slice(0, 20)
    : [];
  out.section_order = Array.isArray(src.section_order)
    ? src.section_order.filter((k) => typeof k === "string" && k.length <= 64).slice(0, 30)
    : [];
  out.custom_sections = Array.isArray(src.custom_sections)
    ? src.custom_sections
        .filter((c) => c && typeof c.id === "string" && c.id.length <= 64)
        .slice(0, MAX_CUSTOM_SECTIONS)
        .map((c) => ({
          id: c.id,
          title: String(c.title || "").slice(0, CUSTOM_TITLE_MAX),
          body: String(c.body || "").slice(0, CUSTOM_BODY_MAX),
        }))
    : [];
  return out;
}

function makeSnapshot(title, template, content) {
  return JSON.stringify({ title, template, content: pickContent(content) });
}

/** True when the student has typed something other than the pre-filled email. */
function hasAnyContent(content) {
  return CONTENT_KEYS.some((key) => key !== "email" && (content[key] || "").trim() !== "");
}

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
  for (const s of c.custom_sections || []) {
    if (s.body.trim()) parts.push(`\n${(s.title || "CUSTOM SECTION").toUpperCase()}\n${s.body}`);
  }
  return parts.filter(Boolean).join("\n").trim();
}

function saveStatusLabel(status, savedAt) {
  if (status === "saving") return "Saving…";
  if (status === "dirty") return "Unsaved changes";
  if (status === "error") return "Not saved. Click Save Draft to retry.";
  if (status === "saved" && savedAt) {
    return `Saved at ${savedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
  }
  return "Autosave is on";
}

function saveStatusClass(status) {
  if (status === "error") return "status-badge status-err";
  if (status === "saved") return "status-badge status-ok";
  if (status === "dirty" || status === "saving") return "status-badge badge-amber";
  return "status-badge badge-indigo";
}

export default function BuilderPage() {
  const { token, user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [drafts, setDrafts] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [title, setTitle] = useState("My Resume Draft");
  const [template, setTemplate] = useState("classic");
  const [content, setContent] = useState(() => blankContent(user?.email || ""));
  const [newSectionTitle, setNewSectionTitle] = useState("");
  const [selection, setSelection] = useState(null); // { field, start, end, text }
  const [checkOptions, setCheckOptions] = useState([]);
  const [tailorCheckId, setTailorCheckId] = useState("");
  const [tailorKeywords, setTailorKeywords] = useState([]);
  const [pickedKeywords, setPickedKeywords] = useState([]);
  const [skillsUsedConfirm, setSkillsUsedConfirm] = useState(false);

  const [consent, setConsent] = useState(false);
  const [polishing, setPolishing] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [error, setError] = useState("");

  // Save state: "idle" | "dirty" | "saving" | "saved" | "error"
  const [saveStatus, setSaveStatus] = useState("idle");
  const [savedAt, setSavedAt] = useState(null);
  const lastSavedRef = useRef(null); // snapshot the server last stored (null = never saved)
  const savingRef = useRef(false);
  const timerRef = useRef(null);

  // Version history
  const [showHistory, setShowHistory] = useState(false);
  const [versions, setVersions] = useState([]);
  const [versionsLoading, setVersionsLoading] = useState(false);

  const fullOrder = fullSectionOrder(content, template);
  const sectionOrder = visibleSectionOrder(content, template);
  const snapshot = makeSnapshot(title, template, content);
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;

  const loadDrafts = useCallback(async () => {
    const res = await apiRequest("/api/builder/drafts", { token });
    if (res.ok && Array.isArray(res.data)) setDrafts(res.data);
  }, [token]);

  const loadVersions = useCallback(
    async (id) => {
      if (!id) {
        setVersions([]);
        return;
      }
      setVersionsLoading(true);
      try {
        const res = await apiRequest(`/api/builder/drafts/${encodeURIComponent(id)}/versions`, { token });
        setVersions(res.ok && Array.isArray(res.data) ? res.data : []);
      } finally {
        setVersionsLoading(false);
      }
    },
    [token]
  );

  useEffect(() => {
    loadDrafts();
  }, [loadDrafts]);

  // Saved checks feed the keyword picker.
  useEffect(() => {
    let cancelled = false;
    apiRequest("/api/analyses", { token })
      .then((res) => {
        if (!cancelled && res.ok && Array.isArray(res.data?.checks)) setCheckOptions(res.data.checks);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    if (showHistory) loadVersions(activeId);
  }, [showHistory, activeId, loadVersions]);

  const setField = (key, val) => setContent((prev) => ({ ...prev, [key]: val }));

  /** Remembers the passage the student highlighted, so only that passage is rewritten. */
  const selectionProps = (field) => ({
    onSelect: (e) => {
      const { selectionStart: start, selectionEnd: end, value } = e.target;
      if (end > start) setSelection({ field, start, end, text: value.slice(start, end) });
      else setSelection((prev) => (prev && prev.field === field ? null : prev));
    },
  });

  const rewriteSelection = async () => {
    if (!selection) return;
    setError("");
    if (!consent) {
      setError("Check the AI disclosure box before polishing text with Groq.");
      return;
    }
    const current = content[selection.field] || "";
    if (current.slice(selection.start, selection.end) !== selection.text) {
      setSelection(null);
      setError("That text changed. Select it again, then rewrite.");
      return;
    }
    setPolishing("selection");
    try {
      const res = await apiRequest("/api/builder/ai-polish", {
        method: "POST",
        token,
        body: { kind: "selection", text: selection.text, target_role: content.target_role, consent: true },
      });
      if (!res.ok) {
        setError(friendlyError(res.data?.error, "AI rewrite failed."));
        return;
      }
      const { field, start, end, text } = selection;
      setContent((prev) => {
        const now = prev[field] || "";
        if (now.slice(start, end) !== text) return prev; // text moved while the request ran: leave it alone
        return { ...prev, [field]: now.slice(0, start) + res.data.polished + now.slice(end) };
      });
      setSelection(null);
      showToast(res.data.note || "Rewrote the selected text.", "success");
    } finally {
      setPolishing("");
    }
  };

  /** Loads the missing keywords of the chosen saved check. Keywords come only from the stored analysis. */
  const chooseTailorCheck = async (id) => {
    setTailorCheckId(id);
    setPickedKeywords([]);
    setTailorKeywords([]);
    if (!id) return;
    const res = await apiRequest(`/api/analyses/${encodeURIComponent(id)}`, { token });
    if (!res.ok) {
      setError(friendlyError(res.data?.error, "Could not load that check."));
      return;
    }
    setTailorKeywords(keywordNames(res.data.missing_keywords));
  };

  const togglePicked = (k) =>
    setPickedKeywords((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));

  /** Rephrases experience (or projects) to use picked keywords only where the text already supports them. */
  const tailorField = async () => {
    setError("");
    if (!consent) {
      setError("Check the AI disclosure box before polishing text with Groq.");
      return;
    }
    if (pickedKeywords.length === 0) {
      setError("Pick at least one keyword to tailor against.");
      return;
    }
    const field = content.experience.trim() ? "experience" : content.projects.trim() ? "projects" : "";
    if (!field) {
      setError("Write your experience or projects first, so AI can rephrase your real wording.");
      return;
    }
    setPolishing("tailor");
    try {
      const res = await apiRequest("/api/builder/ai-polish", {
        method: "POST",
        token,
        body: {
          kind: "tailor",
          text: content[field],
          target_role: content.target_role,
          keywords: pickedKeywords,
          consent: true,
        },
      });
      if (!res.ok) {
        setError(friendlyError(res.data?.error, "Tailoring failed."));
        return;
      }
      setField(field, res.data.polished);
      showToast("Tailored wording applied. Check every line before you save.", "success");
    } finally {
      setPolishing("");
    }
  };

  /** Adds picked keywords to Technical Skills, only after the student confirms they have used them. */
  const addPickedToSkills = () => {
    setError("");
    if (!skillsUsedConfirm) {
      setError("Tick the box confirming you have used these skills.");
      return;
    }
    const existing = content.skills
      .split(/[,\n]/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const toAdd = pickedKeywords.filter((k) => !existing.includes(k.toLowerCase()));
    if (toAdd.length > 0) {
      setField("skills", [content.skills.trim(), toAdd.join(", ")].filter(Boolean).join(", "));
    }
    setPickedKeywords([]);
    setSkillsUsedConfirm(false);
  };

  /** Moves a visible section one place up (dir -1) or down (dir 1). Hidden sections keep their saved place. */
  const moveSection = (key, dir) =>
    setContent((prev) => {
      const full = fullSectionOrder(prev, template);
      const visible = visibleSectionOrder(prev, template);
      const i = visible.indexOf(key);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= visible.length) return prev;
      const next = [...full];
      next[full.indexOf(key)] = visible[j];
      next[full.indexOf(visible[j])] = key;
      return { ...prev, section_order: next };
    });

  const toggleBuiltInSection = (key) =>
    setContent((prev) => {
      const hidden = prev.hidden_sections.includes(key)
        ? prev.hidden_sections.filter((k) => k !== key)
        : [...prev.hidden_sections, key];
      return { ...prev, hidden_sections: hidden, section_order: fullSectionOrder(prev, template) };
    });

  const addCustomSection = (rawTitle) => {
    const title = rawTitle.trim().slice(0, CUSTOM_TITLE_MAX);
    if (!title) return false;
    setContent((prev) => {
      if (prev.custom_sections.length >= MAX_CUSTOM_SECTIONS) return prev;
      const id = `custom-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      return {
        ...prev,
        custom_sections: [...prev.custom_sections, { id, title, body: "" }],
        section_order: [...fullSectionOrder(prev, template), id],
      };
    });
    return true;
  };

  const updateCustomSection = (id, patch) =>
    setContent((prev) => ({
      ...prev,
      custom_sections: prev.custom_sections.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));

  const removeCustomSection = (id) =>
    setContent((prev) => ({
      ...prev,
      custom_sections: prev.custom_sections.filter((c) => c.id !== id),
      section_order: fullSectionOrder(prev, template).filter((k) => k !== id),
    }));

  /**
   * Saves the draft (creates it on first save, updates it afterwards).
   * Autosave calls this silently; the Save Draft button calls it with silent = false.
   * Returns true when the draft is stored, false otherwise.
   */
  const persist = async ({ silent = false } = {}) => {
    if (savingRef.current) return false; // one save at a time; the finished save re-checks for changes

    if (!title.trim()) {
      if (!silent) setError("Please enter a draft title.");
      return false;
    }
    const sent = makeSnapshot(title, template, content);
    if (silent && sent === lastSavedRef.current) return true; // nothing changed since last save

    savingRef.current = true;
    setSaveStatus("saving");
    setError("");
    try {
      const path = activeId
        ? `/api/builder/drafts/${encodeURIComponent(activeId)}`
        : "/api/builder/drafts";
      const res = await apiRequest(path, {
        method: activeId ? "PUT" : "POST",
        token,
        body: { title: title.trim(), template, content: pickContent(content) },
      });
      if (!res.ok) {
        setSaveStatus("error");
        setError(
          friendlyError(
            res.data?.error,
            silent ? "Autosave failed. Click Save Draft to retry." : "Could not save draft."
          )
        );
        return false;
      }

      lastSavedRef.current = sent;
      const savedId = res.data.id;
      if (!activeId) setActiveId(savedId);
      setSavedAt(new Date());
      setSaveStatus(snapshotRef.current === sent ? "saved" : "dirty");
      if (!silent) showToast("Resume draft saved!", "success");
      loadDrafts();
      if (showHistory) loadVersions(savedId);

      // The student kept typing during the save: save the newer text too.
      if (snapshotRef.current !== sent) {
        setTimeout(() => persistRef.current({ silent: true }), AUTOSAVE_DELAY_MS);
      }
      return true;
    } catch (err) {
      setSaveStatus("error");
      setError(friendlyError(err?.message, "Could not reach the server. Click Save Draft to retry."));
      return false;
    } finally {
      savingRef.current = false;
    }
  };

  // Always call the latest render's save function from timers.
  const persistRef = useRef(persist);
  persistRef.current = persist;

  // Autosave: after the student stops typing for a moment, save the draft.
  useEffect(() => {
    if (lastSavedRef.current === null) {
      // A new draft is saved only once the student has entered something.
      if (!hasAnyContent(content)) return undefined;
    } else if (snapshot === lastSavedRef.current) {
      return undefined;
    }
    setSaveStatus((prev) => (prev === "saving" ? prev : "dirty"));
    const timer = setTimeout(() => persistRef.current({ silent: true }), AUTOSAVE_DELAY_MS);
    timerRef.current = timer;
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot]);

  const loadDraft = (d) => {
    const loadedContent = pickContent(d.content);
    const loadedTemplate = d.template || "classic";
    lastSavedRef.current = makeSnapshot(d.title, loadedTemplate, loadedContent);
    setActiveId(d.id);
    setTitle(d.title);
    setTemplate(loadedTemplate);
    setContent(loadedContent);
    setSaveStatus("saved");
    setSavedAt(d.updated_at ? new Date(d.updated_at) : null);
    setError("");
  };

  const startNew = () => {
    lastSavedRef.current = null;
    setActiveId(null);
    setTitle("My Resume Draft");
    setTemplate("classic");
    setContent(blankContent(user?.email || ""));
    setSaveStatus("idle");
    setSavedAt(null);
    setVersions([]);
    setError("");
  };

  const restoreVersion = (v) => {
    setTitle(v.title);
    setTemplate(v.template || "classic");
    setContent(pickContent(v.content));
    setError("");
    showToast("Version loaded. It will be saved automatically.", "success");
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

  /** Saves the latest edits, then opens Resume Check with this resume's text. */
  const checkAtsScore = async () => {
    const plain = draftToPlainText(content);
    if (!plain) {
      setError("Fill in your resume content before checking the ATS score.");
      return;
    }
    const saved = await persist({ silent: true });
    if (!saved) {
      setError("Could not save this resume before checking. Fix the error above, then try again.");
      return;
    }
    navigate("/check", {
      state: { resumeText: plain, resumeTitle: title.trim() || "Resume Builder draft" },
    });
  };

  return (
    <AppShell>
      <header className="page-head no-print">
        <div>
          <h1>AI Resume Builder</h1>
          <p className="subtitle">
            Build an ATS-friendly resume from scratch with 5 templates, live preview, AI polish, version history and
            autosave.
          </p>
        </div>
        <div className="actions-inline">
          <button type="button" className="btn btn-secondary btn-sm" onClick={startNew}>
            New Draft
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={checkAtsScore}>
            Check ATS Score
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
            Export PDF
          </button>
        </div>
      </header>

      <p className="hint no-print" style={{ margin: "-0.5rem 0 0.75rem" }}>
        To save a PDF, click Export PDF and choose &quot;Save as PDF&quot; as the destination in the print dialog.
      </p>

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
              <span className={saveStatusClass(saveStatus)} role="status" aria-live="polite">
                {saveStatusLabel(saveStatus, savedAt)}
              </span>
              <select
                aria-label="Template"
                value={template}
                style={{ width: "auto", minWidth: "145px" }}
                onChange={(e) => setTemplate(e.target.value)}
              >
                {TEMPLATES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ whiteSpace: "nowrap" }}
                disabled={saveStatus === "saving"}
                onClick={() => persist({ silent: false })}
              >
                {saveStatus === "saving" ? "Saving..." : "Save Draft"}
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

          {selection && (
            <div className="alert" role="status" style={{ marginBottom: "0.75rem" }}>
              <p className="hint" style={{ margin: 0 }}>
                Selected in {SECTION_TITLES[selection.field]}: &ldquo;{selection.text.slice(0, 80)}
                {selection.text.length > 80 ? "…" : ""}&rdquo;
              </p>
              <div className="actions" style={{ marginTop: "0.4rem" }}>
                <button type="button" className="btn btn-secondary btn-sm" disabled={Boolean(polishing)} onClick={rewriteSelection}>
                  <IconSpark size={14} /> {polishing === "selection" ? "Rewriting..." : "Rewrite selected text"}
                </button>
                <button type="button" className="btn-secondary btn-sm" onClick={() => setSelection(null)}>
                  Clear selection
                </button>
              </div>
            </div>
          )}

          <fieldset
            className="form-spacing"
            style={{ border: "1px solid var(--line, #e2e8f0)", borderRadius: "0.6rem", padding: "0.75rem", marginBottom: "1rem" }}
          >
            <legend>Job-specific tailoring and keywords</legend>
            <p className="hint">
              Pick a saved check to see its missing keywords. AI rephrases only the wording you already have, and adds a
              keyword only where your text supports it. Skills you have not used are never added unless you confirm.
            </p>
            {checkOptions.length === 0 ? (
              <p className="hint">Run a resume check first to get job keywords.</p>
            ) : (
              <div className="field">
                <label htmlFor="rb-tailor-check">Saved check</label>
                <select id="rb-tailor-check" value={tailorCheckId} onChange={(e) => chooseTailorCheck(e.target.value)}>
                  <option value="">Choose a check</option>
                  {checkOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.job_title || "Untitled job"}
                      {typeof c.score === "number" ? ` (${c.score}/100)` : ""}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {tailorKeywords.length === 0 && tailorCheckId && (
              <p className="hint">This check has no missing keywords.</p>
            )}
            {tailorKeywords.length > 0 && (
              <>
                <div className="tag-list" style={{ margin: "0.5rem 0" }}>
                  {tailorKeywords.map((k) => {
                    const on = pickedKeywords.includes(k);
                    return (
                      <button
                        key={k}
                        type="button"
                        aria-pressed={on}
                        className={on ? "btn btn-primary btn-sm" : "btn-secondary btn-sm"}
                        onClick={() => togglePicked(k)}
                      >
                        {k}
                      </button>
                    );
                  })}
                </div>
                <div className="actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={Boolean(polishing) || pickedKeywords.length === 0}
                    onClick={tailorField}
                  >
                    {polishing === "tailor" ? "Tailoring..." : "Tailor experience to picked keywords"}
                  </button>
                </div>
                <label className="consent-row" style={{ marginTop: "0.6rem" }}>
                  <input type="checkbox" checked={skillsUsedConfirm} onChange={(e) => setSkillsUsedConfirm(e.target.checked)} />
                  <span className="hint">I have actually used the picked skills, so they can go in Technical Skills.</span>
                </label>
                <div className="actions">
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    disabled={pickedKeywords.length === 0}
                    onClick={addPickedToSkills}
                  >
                    Add picked skills to Technical Skills
                  </button>
                </div>
              </>
            )}
          </fieldset>

          <fieldset
            className="form-spacing"
            style={{ border: "1px solid var(--line, #e2e8f0)", borderRadius: "0.6rem", padding: "0.75rem", marginBottom: "1rem" }}
          >
            <legend>Sections on your resume</legend>
            <p className="hint">
              Use the arrows to reorder. Hidden sections are left out of the printed resume, and their text is kept.
              Reordering replaces the template&apos;s default order.
            </p>
            <ol style={{ listStyle: "none", padding: 0, margin: "0.5rem 0 0", display: "grid", gap: "0.4rem" }}>
              {fullOrder.map((key) => {
                const builtIn = isBuiltIn(key);
                const hidden = builtIn && content.hidden_sections.includes(key);
                const custom = builtIn ? null : content.custom_sections.find((c) => c.id === key);
                const label = builtIn ? SECTION_TITLES[key] : custom?.title || "Custom section";
                const pos = sectionOrder.indexOf(key);
                return (
                  <li key={key} style={{ display: "flex", alignItems: "center", gap: "0.4rem", flexWrap: "wrap" }}>
                    <span style={{ flex: 1, minWidth: "8rem", opacity: hidden ? 0.5 : 1 }}>
                      {label}
                      {hidden ? " (hidden)" : ""}
                    </span>
                    {!hidden && (
                      <>
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          aria-label={`Move ${label} up`}
                          disabled={pos <= 0}
                          onClick={() => moveSection(key, -1)}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          aria-label={`Move ${label} down`}
                          disabled={pos < 0 || pos >= sectionOrder.length - 1}
                          onClick={() => moveSection(key, 1)}
                        >
                          ↓
                        </button>
                      </>
                    )}
                    {builtIn ? (
                      <button type="button" className="btn-secondary btn-sm" onClick={() => toggleBuiltInSection(key)}>
                        {hidden ? "Show" : "Hide"}
                      </button>
                    ) : (
                      <button type="button" className="btn-danger-outline btn-sm" onClick={() => removeCustomSection(key)}>
                        Remove
                      </button>
                    )}
                  </li>
                );
              })}
            </ol>

            <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap", marginTop: "0.75rem", alignItems: "center" }}>
              <input
                id="rb-new-section"
                aria-label="New custom section title"
                placeholder="e.g., Achievements"
                maxLength={CUSTOM_TITLE_MAX}
                value={newSectionTitle}
                onChange={(e) => setNewSectionTitle(e.target.value)}
                style={{ flex: 1, minWidth: "10rem" }}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={!newSectionTitle.trim() || content.custom_sections.length >= MAX_CUSTOM_SECTIONS}
                onClick={() => {
                  if (addCustomSection(newSectionTitle)) setNewSectionTitle("");
                }}
              >
                Add custom section
              </button>
            </div>
            <div className="tag-list" style={{ marginTop: "0.5rem" }}>
              {CUSTOM_SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled={content.custom_sections.length >= MAX_CUSTOM_SECTIONS}
                  onClick={() => addCustomSection(s)}
                >
                  + {s}
                </button>
              ))}
            </div>

            {content.custom_sections.map((c) => (
              <div key={c.id} className="field" style={{ marginTop: "0.75rem" }}>
                <label htmlFor={`cs-title-${c.id}`}>Custom section title</label>
                <input
                  id={`cs-title-${c.id}`}
                  maxLength={CUSTOM_TITLE_MAX}
                  value={c.title}
                  onChange={(e) => updateCustomSection(c.id, { title: e.target.value })}
                />
                <label htmlFor={`cs-body-${c.id}`}>Content</label>
                <textarea
                  id={`cs-body-${c.id}`}
                  rows={4}
                  maxLength={CUSTOM_BODY_MAX}
                  placeholder="Only include facts you can verify."
                  value={c.body}
                  onChange={(e) => updateCustomSection(c.id, { body: e.target.value })}
                />
              </div>
            ))}
          </fieldset>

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
              {...selectionProps("summary")}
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
              {...selectionProps("projects")}
            />
          </div>

          <div className="field form-spacing">
            <div className="section-head" style={{ marginBottom: "0.25rem" }}>
              <label htmlFor="rb-exp">Experience / Internships (optional)</label>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={Boolean(polishing)}
                onClick={() => polishField("experience", "experience")}
              >
                <IconSpark size={14} /> {polishing === "experience" ? "Polishing..." : "AI Polish"}
              </button>
            </div>
            <textarea
              id="rb-exp"
              rows={4}
              placeholder="Role — Company (Dates)\n- Key contribution"
              value={content.experience}
              onChange={(e) => setField("experience", e.target.value)}
              {...selectionProps("experience")}
            />
          </div>

          <div className="field form-spacing">
            <label htmlFor="rb-certs">Certifications (optional)</label>
            <textarea
              id="rb-certs"
              rows={2}
              placeholder="Certification Name — Issuer (Year)"
              value={content.certifications}
              onChange={(e) => setField("certifications", e.target.value)}
            />
          </div>

          {/* Version history */}
          <div className="form-spacing">
            <div className="section-head" style={{ marginBottom: "0.35rem" }}>
              <h3>Version history</h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                aria-expanded={showHistory}
                onClick={() => setShowHistory((v) => !v)}
              >
                {showHistory ? "Hide" : "Show"}
              </button>
            </div>
            {showHistory &&
              (!activeId ? (
                <p className="hint">Save this draft to start its version history.</p>
              ) : versionsLoading ? (
                <div className="skeleton skeleton-line" />
              ) : versions.length === 0 ? (
                <p className="hint">
                  No earlier versions yet. A version is kept each time you save a change.
                </p>
              ) : (
                <div className="checks-list">
                  {versions.map((v) => (
                    <div key={v.id} className="check-row">
                      <div className="check-info">
                        <span className="check-title">{v.title}</span>
                        <span className="check-meta">
                          {formatDate(v.created_at)} • {v.template}
                        </span>
                      </div>
                      <div className="check-right">
                        <button type="button" className="btn-secondary btn-sm" onClick={() => restoreVersion(v)}>
                          Restore
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ))}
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

          {sectionOrder.map((key) => {
            if (isBuiltIn(key)) {
              return content[key] ? (
                <div className="paper-section" key={key}>
                  <h3>{SECTION_TITLES[key]}</h3>
                  <p className="paper-text">{content[key]}</p>
                </div>
              ) : null;
            }
            const custom = content.custom_sections.find((c) => c.id === key);
            return custom && custom.body.trim() ? (
              <div className="paper-section" key={key}>
                <h3>{custom.title || "Custom section"}</h3>
                <p className="paper-text">{custom.body}</p>
              </div>
            ) : null;
          })}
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
