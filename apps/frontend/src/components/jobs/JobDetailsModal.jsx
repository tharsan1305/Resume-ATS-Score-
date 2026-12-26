import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { apiRequest, friendlyError } from "../../lib/api.js";
import { IconClose, IconCopy, IconSpark } from "../Icons.jsx";
import {
  AI_PREP_ACTIONS,
  APPLICATION_STATUSES,
  EVENT_TYPES,
  NOTE_CATEGORIES,
  STATUS_META,
  formatDateTime,
  formatShortDate,
  getSafeHref,
  getScoreColorClass,
  splitSkills,
  toDatetimeLocalValue,
} from "./jobUtils.js";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "events", label: "Events & Rounds" },
  { id: "documents", label: "Documents" },
  { id: "analyzer", label: "Skills & AI Analyzer" },
  { id: "timeline", label: "Timeline" },
  { id: "notes", label: "Notes" },
  { id: "reminders", label: "Reminders" },
  { id: "match", label: "Resume Match" },
  { id: "prep", label: "AI Prep" },
];

function SkillGroup({ title, items, tone = "" }) {
  if (!Array.isArray(items) || items.length === 0) return null;
  return (
    <div>
      <h4 style={{ fontSize: "0.82rem", color: "var(--subtle)", margin: "0 0 0.4rem", textTransform: "uppercase" }}>
        {title}
      </h4>
      <div className="jt-tag-list">
        {items.map((item, i) => (
          <span key={`${item}-${i}`} className={`jt-tag${tone ? ` ${tone}` : ""}`}>
            {item}
          </span>
        ))}
      </div>
    </div>
  );
}

export default function JobDetailsModal({
  open,
  appId,
  initialTab = "overview",
  refreshKey = 0,
  onClose,
  onEdit,
  onDelete,
  onConfirm,
  onAppChanged,
}) {
  const { token } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState(initialTab);
  const [app, setApp] = useState(null);
  const [linkedAnalyses, setLinkedAnalyses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  // Quick status update
  const [statusDraft, setStatusDraft] = useState("Saved");
  const [statusNote, setStatusNote] = useState("");
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Timeline
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Notes CRUD
  const [notes, setNotes] = useState([]);
  const [notesLoading, setNotesLoading] = useState(false);
  const [noteForm, setNoteForm] = useState({ id: null, title: "", category: "General", content: "" });
  const [noteSaving, setNoteSaving] = useState(false);

  // Reminders CRUD
  const [reminders, setReminders] = useState([]);
  const [remindersLoading, setRemindersLoading] = useState(false);
  const [remForm, setRemForm] = useState({ id: null, title: "", description: "", reminder_at: "", is_completed: false });
  const [remSaving, setRemSaving] = useState(false);

  // Events & Rounds
  const [events, setEvents] = useState([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventForm, setEventForm] = useState({
    event_type: "interview_round",
    title: "",
    event_date: "",
    details: "",
  });
  const [eventSaving, setEventSaving] = useState(false);

  // Documents
  const [documents, setDocuments] = useState([]);
  const [documentsLoading, setDocumentsLoading] = useState(false);
  const [docResumeId, setDocResumeId] = useState("");
  const [docType, setDocType] = useState("Resume");
  const [docLabel, setDocLabel] = useState("");
  const [docSaving, setDocSaving] = useState(false);

  // Resume Match
  const [resumes, setResumes] = useState([]);
  const [resumesLoaded, setResumesLoaded] = useState(false);
  const [selectedResumeId, setSelectedResumeId] = useState("");
  const [matching, setMatching] = useState(false);
  const [matchResult, setMatchResult] = useState(null);
  const [matchError, setMatchError] = useState("");

  // AI Analyzer
  const [aiConsent, setAiConsent] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisData, setAnalysisData] = useState(null);
  const [analysisError, setAnalysisError] = useState("");

  // AI Prep
  const [prepNotes, setPrepNotes] = useState("");
  const [prepLoading, setPrepLoading] = useState("");
  const [prepOutput, setPrepOutput] = useState(null);
  const [prepError, setPrepError] = useState("");

  const loadDetail = useCallback(async () => {
    if (!appId) return;
    setLoading(true);
    setLoadError("");
    const res = await apiRequest(`/api/applications/${encodeURIComponent(appId)}`, { token });
    if (res.ok && res.data) {
      const { linked_analyses, ...rest } = res.data;
      setApp(rest);
      setStatusDraft(rest.status || "Saved");
      setLinkedAnalyses(Array.isArray(linked_analyses) ? linked_analyses : []);
    } else {
      setLoadError(friendlyError(res.data?.error, "Could not load application details."));
    }
    setLoading(false);
  }, [appId, token]);

  const loadHistory = useCallback(async () => {
    if (!appId) return;
    setHistoryLoading(true);
    const res = await apiRequest(`/api/applications/${encodeURIComponent(appId)}/history`, { token });
    if (res.ok && Array.isArray(res.data)) setHistory(res.data);
    setHistoryLoading(false);
  }, [appId, token]);

  const loadNotes = useCallback(async () => {
    if (!appId) return;
    setNotesLoading(true);
    const res = await apiRequest(`/api/applications/${encodeURIComponent(appId)}/notes`, { token });
    if (res.ok && Array.isArray(res.data)) setNotes(res.data);
    setNotesLoading(false);
  }, [appId, token]);

  const loadReminders = useCallback(async () => {
    if (!appId) return;
    setRemindersLoading(true);
    const res = await apiRequest(`/api/applications/${encodeURIComponent(appId)}/reminders`, { token });
    if (res.ok && Array.isArray(res.data)) setReminders(res.data);
    setRemindersLoading(false);
  }, [appId, token]);

  const loadEvents = useCallback(async () => {
    if (!appId) return;
    setEventsLoading(true);
    const res = await apiRequest(`/api/applications/${encodeURIComponent(appId)}/events`, { token });
    if (res.ok && Array.isArray(res.data)) setEvents(res.data);
    setEventsLoading(false);
  }, [appId, token]);

  const loadDocuments = useCallback(async () => {
    if (!appId) return;
    setDocumentsLoading(true);
    const res = await apiRequest(`/api/applications/${encodeURIComponent(appId)}/documents`, { token });
    if (res.ok && Array.isArray(res.data)) setDocuments(res.data);
    setDocumentsLoading(false);
  }, [appId, token]);

  const loadResumes = useCallback(async () => {
    const res = await apiRequest("/api/resumes", { token });
    if (res.ok && Array.isArray(res.data)) {
      const ready = res.data.filter((r) => r.extraction_status === "completed");
      setResumes(ready);
      if (ready.length > 0) setSelectedResumeId((prev) => prev || ready[0].id);
    }
    setResumesLoaded(true);
  }, [token]);

  useEffect(() => {
    if (!open || !appId) return;
    setTab(initialTab || "overview");
    setAnalysisData(null);
    setAnalysisError("");
    setPrepOutput(null);
    setPrepError("");
    setMatchResult(null);
    setMatchError("");
    setStatusNote("");
    setNoteForm({ id: null, title: "", category: "General", content: "" });
    setRemForm({ id: null, title: "", description: "", reminder_at: "", is_completed: false });
    loadDetail();
    loadHistory();
    loadNotes();
    loadReminders();
    loadEvents();
    loadDocuments();
    if (!resumesLoaded) loadResumes();
  }, [
    open,
    appId,
    initialTab,
    loadDetail,
    loadHistory,
    loadNotes,
    loadReminders,
    loadEvents,
    loadDocuments,
    loadResumes,
    resumesLoaded,
  ]);

  useEffect(() => {
    if (!open || !appId || refreshKey === 0) return;
    loadDetail();
    loadHistory();
    loadEvents();
    loadDocuments();
  }, [open, appId, refreshKey, loadDetail, loadHistory, loadEvents, loadDocuments]);

  if (!open) return null;

  const submitEvent = async (e) => {
    e.preventDefault();
    if (!eventForm.title.trim() || !eventForm.event_date.trim()) {
      showToast("Event title and date are required.", "error");
      return;
    }
    setEventSaving(true);
    try {
      const res = await apiRequest(`/api/applications/${encodeURIComponent(appId)}/events`, {
        method: "POST",
        token,
        body: {
          event_type: eventForm.event_type,
          title: eventForm.title.trim(),
          event_date: eventForm.event_date.trim(),
          details: eventForm.details.trim(),
        },
      });
      if (!res.ok) {
        showToast(friendlyError(res.data?.error, "Could not add event."), "error");
        return;
      }
      setEventForm({ event_type: "interview_round", title: "", event_date: "", details: "" });
      showToast("Event added.", "success");
      loadEvents();
    } finally {
      setEventSaving(false);
    }
  };

  const deleteEvent = async (eventId) => {
    const res = await apiRequest(
      `/api/applications/${encodeURIComponent(appId)}/events/${encodeURIComponent(eventId)}`,
      { method: "DELETE", token }
    );
    if (res.ok) {
      setEvents((prev) => prev.filter((ev) => ev.id !== eventId));
      showToast("Event deleted.", "success");
    } else {
      showToast(friendlyError(res.data?.error, "Could not delete event."), "error");
    }
  };

  const attachDocument = async (e) => {
    e.preventDefault();
    if (!docResumeId && !docLabel.trim()) {
      showToast("Select a saved resume or enter a document label.", "error");
      return;
    }
    setDocSaving(true);
    try {
      const res = await apiRequest(`/api/applications/${encodeURIComponent(appId)}/documents`, {
        method: "POST",
        token,
        body: {
          resume_id: docResumeId || null,
          document_type: docType,
          label: docLabel.trim(),
        },
      });
      if (!res.ok) {
        showToast(friendlyError(res.data?.error, "Could not attach document."), "error");
        return;
      }
      setDocLabel("");
      showToast("Document attached.", "success");
      loadDocuments();
    } finally {
      setDocSaving(false);
    }
  };

  const deleteDocument = async (docId) => {
    const res = await apiRequest(
      `/api/applications/${encodeURIComponent(appId)}/documents/${encodeURIComponent(docId)}`,
      { method: "DELETE", token }
    );
    if (res.ok) {
      setDocuments((prev) => prev.filter((d) => d.id !== docId));
      showToast("Document removed.", "success");
    } else {
      showToast(friendlyError(res.data?.error, "Could not remove document."), "error");
    }
  };

  const handleStatusUpdate = async (e) => {
    e.preventDefault();
    if (!app || updatingStatus) return;
    setUpdatingStatus(true);
    try {
      const res = await apiRequest(`/api/applications/${encodeURIComponent(app.id)}/status`, {
        method: "PATCH",
        token,
        body: { status: statusDraft, note: statusNote.trim() || null },
      });
      if (!res.ok) {
        showToast(friendlyError(res.data?.error, "Could not update status."), "error");
        return;
      }
      setApp(res.data);
      setStatusNote("");
      showToast(`Status updated to ${res.data.status}.`, "success");
      loadHistory();
      onAppChanged?.();
    } finally {
      setUpdatingStatus(false);
    }
  };

  /* Notes handlers */
  const submitNote = async (e) => {
    e.preventDefault();
    if (!noteForm.title.trim()) {
      showToast("Note title is required.", "error");
      return;
    }
    setNoteSaving(true);
    try {
      const isEdit = Boolean(noteForm.id);
      const url = isEdit
        ? `/api/applications/${encodeURIComponent(appId)}/notes/${encodeURIComponent(noteForm.id)}`
        : `/api/applications/${encodeURIComponent(appId)}/notes`;
      const res = await apiRequest(url, {
        method: isEdit ? "PUT" : "POST",
        token,
        body: {
          title: noteForm.title.trim(),
          category: noteForm.category,
          content: noteForm.content,
        },
      });
      if (!res.ok) {
        showToast(friendlyError(res.data?.error, "Could not save note."), "error");
        return;
      }
      setNoteForm({ id: null, title: "", category: "General", content: "" });
      showToast(isEdit ? "Note updated." : "Note added.", "success");
      loadNotes();
    } finally {
      setNoteSaving(false);
    }
  };

  const deleteNote = async (noteId) => {
    const res = await apiRequest(
      `/api/applications/${encodeURIComponent(appId)}/notes/${encodeURIComponent(noteId)}`,
      { method: "DELETE", token }
    );
    if (res.ok) {
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
      showToast("Note deleted.", "success");
    } else {
      showToast(friendlyError(res.data?.error, "Could not delete note."), "error");
    }
  };

  /* Reminders handlers */
  const submitReminder = async (e) => {
    e.preventDefault();
    if (!remForm.title.trim() || !remForm.reminder_at) {
      showToast("Reminder title and date/time are required.", "error");
      return;
    }
    setRemSaving(true);
    try {
      const isEdit = Boolean(remForm.id);
      const url = isEdit
        ? `/api/applications/${encodeURIComponent(appId)}/reminders/${encodeURIComponent(remForm.id)}`
        : `/api/applications/${encodeURIComponent(appId)}/reminders`;
      const res = await apiRequest(url, {
        method: isEdit ? "PUT" : "POST",
        token,
        body: {
          title: remForm.title.trim(),
          description: remForm.description,
          reminder_at: new Date(remForm.reminder_at).toISOString(),
          is_completed: Boolean(remForm.is_completed),
        },
      });
      if (!res.ok) {
        showToast(friendlyError(res.data?.error, "Could not save reminder."), "error");
        return;
      }
      setRemForm({ id: null, title: "", description: "", reminder_at: "", is_completed: false });
      showToast(isEdit ? "Reminder updated." : "Reminder added.", "success");
      loadReminders();
      onAppChanged?.();
    } finally {
      setRemSaving(false);
    }
  };

  const toggleReminder = async (rem) => {
    const res = await apiRequest(
      `/api/applications/${encodeURIComponent(appId)}/reminders/${encodeURIComponent(rem.id)}`,
      {
        method: "PUT",
        token,
        body: {
          title: rem.title,
          description: rem.description || "",
          reminder_at: rem.reminder_at,
          is_completed: !rem.is_completed,
        },
      }
    );
    if (res.ok) {
      setReminders((prev) => prev.map((r) => (r.id === rem.id ? res.data : r)));
      showToast(res.data.is_completed ? "Reminder completed." : "Reminder reopened.", "success");
      onAppChanged?.();
    } else {
      showToast(friendlyError(res.data?.error, "Could not update reminder."), "error");
    }
  };

  const deleteReminder = async (remId) => {
    const res = await apiRequest(
      `/api/applications/${encodeURIComponent(appId)}/reminders/${encodeURIComponent(remId)}`,
      { method: "DELETE", token }
    );
    if (res.ok) {
      setReminders((prev) => prev.filter((r) => r.id !== remId));
      showToast("Reminder deleted.", "success");
      onAppChanged?.();
    } else {
      showToast(friendlyError(res.data?.error, "Could not delete reminder."), "error");
    }
  };

  /* Resume Match handler */
  const runResumeMatch = async () => {
    if (!selectedResumeId) {
      setMatchError("Please select an uploaded resume first.");
      return;
    }
    setMatching(true);
    setMatchError("");
    try {
      const res = await apiRequest(`/api/applications/${encodeURIComponent(appId)}/resume-match`, {
        method: "POST",
        token,
        body: { resume_id: selectedResumeId },
      });
      if (!res.ok) {
        setMatchError(friendlyError(res.data?.error, "Could not run ATS resume match."));
        return;
      }
      setMatchResult(res.data);
      showToast(`ATS Match Score: ${res.data.score}/100`, "success");
      loadDetail();
    } finally {
      setMatching(false);
    }
  };

  /* AI Description Analyzer */
  const runAnalyzer = async () => {
    if (!aiConsent) {
      setAnalysisError("Please confirm the AI privacy disclosure checkbox first.");
      return;
    }
    setAnalyzing(true);
    setAnalysisError("");
    try {
      const res = await apiRequest(
        `/api/applications/${encodeURIComponent(appId)}/analyze-description`,
        {
          method: "POST",
          token,
          body: { consent: true },
        }
      );
      if (!res.ok) {
        setAnalysisError(friendlyError(res.data?.error, "AI analysis failed."));
        return;
      }
      setAnalysisData(res.data);
      showToast("Job description analyzed!", "success");
    } finally {
      setAnalyzing(false);
    }
  };

  /* AI Prep */
  const runAiPrep = async (actionId) => {
    if (!aiConsent) {
      setPrepError("Please confirm the AI privacy disclosure checkbox first.");
      return;
    }
    setPrepLoading(actionId);
    setPrepError("");
    try {
      const res = await apiRequest(`/api/applications/${encodeURIComponent(appId)}/ai-prep`, {
        method: "POST",
        token,
        body: { action: actionId, consent: true, notes: prepNotes.trim() || null },
      });
      if (!res.ok) {
        setPrepError(friendlyError(res.data?.error, "AI preparation request failed."));
        return;
      }
      setPrepOutput(res.data);
    } finally {
      setPrepLoading("");
    }
  };

  const copyText = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast("Copied to clipboard!", "success");
    } catch {
      showToast("Could not copy text.", "error");
    }
  };

  const websiteHref = app ? getSafeHref(app.company_website) : null;
  const careersHref = app ? getSafeHref(app.careers_url) : null;
  const postingHref = app ? getSafeHref(app.job_posting_url) : null;
  const reqSkillsList = app ? splitSkills(app.required_skills) : [];
  const prefSkillsList = app ? splitSkills(app.preferred_skills) : [];
  const statusBadgeClass = app ? STATUS_META[app.status]?.badgeClass || "jt-badge-saved" : "";

  return (
    <div
      className="jt-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="jt-detail-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="jt-modal is-wide">
        <div className="jt-modal-head">
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.55rem", flexWrap: "wrap" }}>
              <h2 id="jt-detail-title" style={{ margin: 0 }}>
                {app ? `${app.company} — ${app.role}` : "Application Details"}
              </h2>
              {app && <span className={`jt-badge ${statusBadgeClass}`}>{app.status}</span>}
            </div>
            {app && (
              <p className="subtitle" style={{ fontSize: "0.84rem", marginTop: "0.2rem" }}>
                {[app.location, app.employment_type, app.work_mode, app.salary_range]
                  .filter(Boolean)
                  .join(" • ") || "No logistics added yet"}
              </p>
            )}
          </div>
          <div className="actions-inline">
            {app && (
              <>
                {onConfirm && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onConfirm(app)}
                  >
                    {app.application_submitted ? "Confirmed ✓" : "Confirm External Application"}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onEdit(app)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="btn-danger-outline btn-sm"
                  onClick={() => onDelete(app)}
                >
                  Delete
                </button>
              </>
            )}
            <button type="button" className="btn btn-secondary btn-sm" onClick={onClose} aria-label="Close modal">
              <IconClose size={16} />
            </button>
          </div>
        </div>

        <div className="jt-tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`jt-tab${tab === t.id ? " is-active" : ""}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
              {t.id === "events" && events.length > 0 ? ` (${events.length})` : ""}
              {t.id === "documents" && documents.length > 0 ? ` (${documents.length})` : ""}
              {t.id === "notes" && notes.length > 0 ? ` (${notes.length})` : ""}
              {t.id === "reminders" && reminders.length > 0 ? ` (${reminders.length})` : ""}
              {t.id === "match" && linkedAnalyses.length > 0 ? ` (${linkedAnalyses.length})` : ""}
            </button>
          ))}
        </div>

        <div className="jt-modal-body">
          {loading ? (
            <div className="skeleton skeleton-box" />
          ) : loadError ? (
            <div className="alert alert-error">{loadError}</div>
          ) : !app ? null : tab === "overview" ? (
            <>
              <form onSubmit={handleStatusUpdate} className="jt-form-section">
                <h3>Quick Status Update</h3>
                <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap", alignItems: "end" }}>
                  <div className="field" style={{ minWidth: "150px" }}>
                    <label htmlFor="jt-qs-status">Status</label>
                    <select
                      id="jt-qs-status"
                      value={statusDraft}
                      onChange={(e) => setStatusDraft(e.target.value)}
                    >
                      {APPLICATION_STATUSES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field" style={{ flex: 1, minWidth: "200px" }}>
                    <label htmlFor="jt-qs-note">Timeline Note (optional)</label>
                    <input
                      id="jt-qs-note"
                      value={statusNote}
                      onChange={(e) => setStatusNote(e.target.value)}
                      placeholder="e.g., Completed online coding round"
                      maxLength={1000}
                    />
                  </div>
                  <button type="submit" className="btn btn-primary btn-sm" disabled={updatingStatus}>
                    {updatingStatus ? "Updating..." : "Update Status"}
                  </button>
                </div>
              </form>

              <div className="jt-form-section">
                <h3>Application Summary</h3>
                <dl className="jt-dl">
                  <div>
                    <dt>Applied Date</dt>
                    <dd>{formatShortDate(app.applied_date)}</dd>
                  </div>
                  <div>
                    <dt>Deadline</dt>
                    <dd>{formatShortDate(app.deadline)}</dd>
                  </div>
                  <div>
                    <dt>Source Platform</dt>
                    <dd>{app.source_platform || "Manual"}</dd>
                  </div>
                  <div>
                    <dt>External Job ID</dt>
                    <dd>{app.external_job_id || "—"}</dd>
                  </div>
                  <div>
                    <dt>Submission Confirmed</dt>
                    <dd>{app.application_submitted ? "Yes (Submitted)" : "Not confirmed yet"}</dd>
                  </div>
                  <div>
                    <dt>Confirmation Ref</dt>
                    <dd>{app.confirmation_ref || "—"}</dd>
                  </div>
                  {app.experience_requirements && (
                    <div>
                      <dt>Experience Required</dt>
                      <dd>{app.experience_requirements}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Contact Person</dt>
                    <dd>{app.contact_person || "—"}</dd>
                  </div>
                  <div>
                    <dt>Contact Email</dt>
                    <dd>
                      {app.contact_email ? (
                        <a href={`mailto:${app.contact_email}`}>{app.contact_email}</a>
                      ) : (
                        "—"
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Last Updated</dt>
                    <dd>{formatDateTime(app.updated_at)}</dd>
                  </div>
                  <div>
                    <dt>Links</dt>
                    <dd style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
                      {websiteHref && (
                        <a href={websiteHref} target="_blank" rel="noopener noreferrer">
                          Website ↗
                        </a>
                      )}
                      {careersHref && (
                        <a href={careersHref} target="_blank" rel="noopener noreferrer">
                          Careers ↗
                        </a>
                      )}
                      {postingHref && (
                        <a href={postingHref} target="_blank" rel="noopener noreferrer">
                          Job Posting ↗
                        </a>
                      )}
                      {!websiteHref && !careersHref && !postingHref && "—"}
                    </dd>
                  </div>
                </dl>
              </div>

              {(reqSkillsList.length > 0 || prefSkillsList.length > 0) && (
                <div className="jt-form-section" style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                  <SkillGroup title="Required Skills" items={reqSkillsList} />
                  <SkillGroup title="Preferred Skills" items={prefSkillsList} tone="teal" />
                </div>
              )}

              {app.notes && (
                <div className="jt-form-section">
                  <h3>Summary Notes</h3>
                  <div className="jt-jd-box">{app.notes}</div>
                </div>
              )}

              <div className="jt-form-section">
                <h3>Job Description</h3>
                {app.job_description ? (
                  <div className="jt-jd-box">{app.job_description}</div>
                ) : (
                  <p className="subtitle" style={{ fontSize: "0.86rem" }}>
                    No job description saved yet. Click Edit to paste it for Resume Match and AI Analysis.
                  </p>
                )}
              </div>
            </>
          ) : tab === "events" ? (
            <>
              <form onSubmit={submitEvent} className="jt-form-section">
                <h3>Add Event / Interview Round</h3>
                <div className="jt-form-grid-2">
                  <div className="jt-field">
                    <label>Event Type</label>
                    <select
                      className="jt-input"
                      value={eventForm.event_type}
                      onChange={(e) =>
                        setEventForm((prev) => ({ ...prev, event_type: e.target.value }))
                      }
                    >
                      {EVENT_TYPES.map((et) => (
                        <option key={et.value} value={et.value}>
                          {et.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="jt-field">
                    <label>Date *</label>
                    <input
                      type="date"
                      className="jt-input"
                      value={eventForm.event_date}
                      onChange={(e) =>
                        setEventForm((prev) => ({ ...prev, event_date: e.target.value }))
                      }
                      required
                    />
                  </div>
                  <div className="jt-field jt-field-full">
                    <label>Title *</label>
                    <input
                      className="jt-input"
                      value={eventForm.title}
                      onChange={(e) =>
                        setEventForm((prev) => ({ ...prev, title: e.target.value }))
                      }
                      placeholder="e.g. Technical Round 1 - DSA & System Design"
                      required
                    />
                  </div>
                  <div className="jt-field jt-field-full">
                    <label>Details</label>
                    <textarea
                      className="jt-textarea"
                      rows={2}
                      value={eventForm.details}
                      onChange={(e) =>
                        setEventForm((prev) => ({ ...prev, details: e.target.value }))
                      }
                      placeholder="Interviewer name, topics, or outcome..."
                    />
                  </div>
                </div>
                <div style={{ marginTop: "0.65rem" }}>
                  <button type="submit" className="btn btn-primary btn-sm" disabled={eventSaving}>
                    {eventSaving ? "Saving..." : "Add Event"}
                  </button>
                </div>
              </form>

              <div className="jt-form-section">
                <h3>Recorded Events & Rounds</h3>
                {eventsLoading ? (
                  <div className="skeleton skeleton-box" />
                ) : events.length === 0 ? (
                  <p className="subtitle">No events or rounds recorded yet.</p>
                ) : (
                  <div className="jt-list-stack">
                    {events.map((ev) => (
                      <div key={ev.id} className="jt-list-card">
                        <div className="jt-list-card-head">
                          <div>
                            <span className="jt-badge jt-badge-applied" style={{ marginRight: "0.5rem" }}>
                              {EVENT_TYPES.find((t) => t.value === ev.event_type)?.label || ev.event_type}
                            </span>
                            <strong>{ev.title}</strong>
                          </div>
                          <div className="actions-inline">
                            <span className="subtitle" style={{ fontSize: "0.82rem" }}>
                              {formatShortDate(ev.event_date)}
                            </span>
                            <button
                              type="button"
                              className="btn-danger-outline btn-sm"
                              onClick={() => deleteEvent(ev.id)}
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                        {ev.details && <p style={{ margin: "0.45rem 0 0", fontSize: "0.88rem" }}>{ev.details}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : tab === "documents" ? (
            <>
              <form onSubmit={attachDocument} className="jt-form-section">
                <h3>Attach Saved Resume or Document</h3>
                <div className="jt-form-grid-2">
                  <div className="jt-field">
                    <label>Saved Resume</label>
                    <select
                      className="jt-input"
                      value={docResumeId}
                      onChange={(e) => setDocResumeId(e.target.value)}
                    >
                      <option value="">-- Optional: Pick saved resume --</option>
                      {resumes.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.file_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="jt-field">
                    <label>Document Type</label>
                    <select
                      className="jt-input"
                      value={docType}
                      onChange={(e) => setDocType(e.target.value)}
                    >
                      <option value="Resume">Resume</option>
                      <option value="Cover Letter">Cover Letter</option>
                      <option value="Portfolio">Portfolio</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div className="jt-field jt-field-full">
                    <label>Label (optional if resume selected)</label>
                    <input
                      className="jt-input"
                      value={docLabel}
                      onChange={(e) => setDocLabel(e.target.value)}
                      placeholder="e.g. Tailored Backend Resume v2"
                    />
                  </div>
                </div>
                <div style={{ marginTop: "0.65rem" }}>
                  <button type="submit" className="btn btn-primary btn-sm" disabled={docSaving}>
                    {docSaving ? "Attaching..." : "Attach Document"}
                  </button>
                </div>
              </form>

              <div className="jt-form-section">
                <h3>Attached Documents</h3>
                {documentsLoading ? (
                  <div className="skeleton skeleton-box" />
                ) : documents.length === 0 ? (
                  <p className="subtitle">No documents attached to this application yet.</p>
                ) : (
                  <div className="jt-list-stack">
                    {documents.map((doc) => (
                      <div key={doc.id} className="jt-list-card">
                        <div className="jt-list-card-head">
                          <div>
                            <span className="jt-badge jt-badge-saved" style={{ marginRight: "0.5rem" }}>
                              {doc.document_type}
                            </span>
                            <strong>{doc.label}</strong>
                          </div>
                          <div className="actions-inline">
                            <span className="subtitle" style={{ fontSize: "0.82rem" }}>
                              {formatDateTime(doc.created_at)}
                            </span>
                            <button
                              type="button"
                              className="btn-danger-outline btn-sm"
                              onClick={() => deleteDocument(doc.id)}
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : tab === "analyzer" ? (
            <>
              <div className="jt-consent-row">
                <input
                  id="jt-ai-consent-analyzer"
                  type="checkbox"
                  checked={aiConsent}
                  onChange={(e) => setAiConsent(e.target.checked)}
                />
                <label htmlFor="jt-ai-consent-analyzer">
                  I agree to send this job description text to the configured AI provider (Groq) strictly to extract structured requirements. My original job description will never be overwritten.
                </label>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={analyzing || !app.job_description}
                  onClick={runAnalyzer}
                >
                  <IconSpark size={16} />{" "}
                  {analyzing ? "Analyzing Description..." : "Analyze Job Description"}
                </button>
                {!app.job_description && (
                  <span className="hint">Add a job description in Edit first.</span>
                )}
              </div>

              {analysisError && <div className="alert alert-error">{analysisError}</div>}

              {analysisData && (
                <div className="jt-form-section" style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
                    <h3 style={{ margin: 0 }}>
                      Extracted: {analysisData.job_title} at {analysisData.company_name}
                    </h3>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => copyText(JSON.stringify(analysisData, null, 2))}
                    >
                      <IconCopy size={14} /> Copy JSON
                    </button>
                  </div>
                  <SkillGroup title="Required Skills" items={analysisData.required_skills} />
                  <SkillGroup title="Preferred Skills" items={analysisData.preferred_skills} tone="teal" />
                  <SkillGroup title="Programming Languages" items={analysisData.programming_languages} />
                  <SkillGroup title="Frameworks & Libraries" items={analysisData.frameworks} />
                  <SkillGroup title="Databases" items={analysisData.databases} tone="amber" />
                  <SkillGroup title="Cloud Platforms" items={analysisData.cloud_platforms} tone="teal" />
                  <SkillGroup title="Important Keywords" items={analysisData.important_keywords} />

                  {analysisData.experience_requirements?.length > 0 && (
                    <div>
                      <h4 style={{ fontSize: "0.82rem", color: "var(--subtle)", margin: "0 0 0.35rem", textTransform: "uppercase" }}>
                        Experience Requirements
                      </h4>
                      <ul style={{ margin: 0, paddingLeft: "1.2rem", fontSize: "0.88rem" }}>
                        {analysisData.experience_requirements.map((item, i) => <li key={i}>{item}</li>)}
                      </ul>
                    </div>
                  )}

                  {analysisData.education_requirements?.length > 0 && (
                    <div>
                      <h4 style={{ fontSize: "0.82rem", color: "var(--subtle)", margin: "0 0 0.35rem", textTransform: "uppercase" }}>
                        Education Requirements
                      </h4>
                      <ul style={{ margin: 0, paddingLeft: "1.2rem", fontSize: "0.88rem" }}>
                        {analysisData.education_requirements.map((item, i) => <li key={i}>{item}</li>)}
                      </ul>
                    </div>
                  )}

                  {analysisData.responsibilities?.length > 0 && (
                    <div>
                      <h4 style={{ fontSize: "0.82rem", color: "var(--subtle)", margin: "0 0 0.35rem", textTransform: "uppercase" }}>
                        Key Responsibilities
                      </h4>
                      <ul style={{ margin: 0, paddingLeft: "1.2rem", fontSize: "0.88rem" }}>
                        {analysisData.responsibilities.map((item, i) => <li key={i}>{item}</li>)}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : tab === "timeline" ? (
            <>
              <form onSubmit={handleStatusUpdate} className="jt-form-section">
                <h3>Log Status Change / Update</h3>
                <div className="jt-form-grid-2" style={{ marginBottom: "0.65rem" }}>
                  <div className="field">
                    <label htmlFor="jt-tl-status">New Status</label>
                    <select
                      id="jt-tl-status"
                      value={statusDraft}
                      onChange={(e) => setStatusDraft(e.target.value)}
                    >
                      {APPLICATION_STATUSES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="jt-tl-note">Note</label>
                    <input
                      id="jt-tl-note"
                      value={statusNote}
                      onChange={(e) => setStatusNote(e.target.value)}
                      placeholder="Interview scheduled, assessment submitted..."
                      maxLength={1000}
                    />
                  </div>
                </div>
                <button type="submit" className="btn btn-primary btn-sm" disabled={updatingStatus}>
                  {updatingStatus ? "Saving..." : "Record Event"}
                </button>
              </form>

              {historyLoading ? (
                <div className="skeleton skeleton-box" />
              ) : history.length === 0 ? (
                <p className="subtitle">No status history recorded yet.</p>
              ) : (
                <div className="jt-timeline">
                  {history.map((h) => (
                    <div key={h.id} className="jt-timeline-item">
                      <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem", flexWrap: "wrap", alignItems: "center" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", flexWrap: "wrap" }}>
                          {h.previous_status ? (
                            <>
                              <span className={`jt-badge ${STATUS_META[h.previous_status]?.badgeClass || "jt-badge-saved"}`}>
                                {h.previous_status}
                              </span>
                              <span aria-hidden="true">&rarr;</span>
                            </>
                          ) : null}
                          <span className={`jt-badge ${STATUS_META[h.new_status]?.badgeClass || "jt-badge-saved"}`}>
                            {h.new_status}
                          </span>
                        </div>
                        <span className="hint">{formatDateTime(h.changed_at)}</span>
                      </div>
                      {h.note && <p style={{ margin: "0.4rem 0 0", fontSize: "0.86rem" }}>{h.note}</p>}
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : tab === "notes" ? (
            <>
              <form onSubmit={submitNote} className="jt-form-section">
                <h3>{noteForm.id ? "Edit Note" : "Add Categorized Note"}</h3>
                <div className="jt-form-grid-2" style={{ marginBottom: "0.65rem" }}>
                  <div className="field">
                    <label htmlFor="jt-n-title">Title *</label>
                    <input
                      id="jt-n-title"
                      value={noteForm.title}
                      onChange={(e) => setNoteForm({ ...noteForm, title: e.target.value })}
                      placeholder="e.g., Recruiter phone screen notes"
                      maxLength={150}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="jt-n-cat">Category</label>
                    <select
                      id="jt-n-cat"
                      value={noteForm.category}
                      onChange={(e) => setNoteForm({ ...noteForm, category: e.target.value })}
                    >
                      {NOTE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="field" style={{ marginBottom: "0.65rem" }}>
                  <label htmlFor="jt-n-content">Content</label>
                  <textarea
                    id="jt-n-content"
                    rows={3}
                    value={noteForm.content}
                    onChange={(e) => setNoteForm({ ...noteForm, content: e.target.value })}
                    placeholder="Key takeaways, questions asked, links, follow-up details..."
                  />
                </div>
                <div className="actions-inline">
                  <button type="submit" className="btn btn-primary btn-sm" disabled={noteSaving}>
                    {noteSaving ? "Saving..." : noteForm.id ? "Update Note" : "Add Note"}
                  </button>
                  {noteForm.id && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setNoteForm({ id: null, title: "", category: "General", content: "" })}
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>
              </form>

              {notesLoading ? (
                <div className="skeleton skeleton-box" />
              ) : notes.length === 0 ? (
                <p className="subtitle">No notes saved for this application yet.</p>
              ) : (
                <div className="jt-sub-list">
                  {notes.map((n) => (
                    <div key={n.id} className="jt-sub-card">
                      <div className="jt-sub-card-head">
                        <div>
                          <strong>{n.title}</strong>
                          <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", marginTop: "0.2rem" }}>
                            <span className="jt-meta-pill">{n.category}</span>
                            <span className="hint">{formatDateTime(n.updated_at)}</span>
                          </div>
                        </div>
                        <div className="actions-inline">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() =>
                              setNoteForm({
                                id: n.id,
                                title: n.title,
                                category: n.category,
                                content: n.content || "",
                              })
                            }
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn-danger-outline btn-sm"
                            onClick={() => deleteNote(n.id)}
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                      {n.content && (
                        <p style={{ margin: "0.3rem 0 0", fontSize: "0.87rem", whiteSpace: "pre-wrap" }}>
                          {n.content}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : tab === "reminders" ? (
            <>
              <form onSubmit={submitReminder} className="jt-form-section">
                <h3>{remForm.id ? "Edit Reminder" : "Add Reminder"}</h3>
                <div className="jt-form-grid-2" style={{ marginBottom: "0.65rem" }}>
                  <div className="field">
                    <label htmlFor="jt-r-title">Title *</label>
                    <input
                      id="jt-r-title"
                      value={remForm.title}
                      onChange={(e) => setRemForm({ ...remForm, title: e.target.value })}
                      placeholder="e.g., Follow up with recruiter"
                      maxLength={150}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="jt-r-at">Date &amp; Time *</label>
                    <input
                      id="jt-r-at"
                      type="datetime-local"
                      value={remForm.reminder_at}
                      onChange={(e) => setRemForm({ ...remForm, reminder_at: e.target.value })}
                    />
                  </div>
                </div>
                <div className="field" style={{ marginBottom: "0.65rem" }}>
                  <label htmlFor="jt-r-desc">Description (optional)</label>
                  <input
                    id="jt-r-desc"
                    value={remForm.description}
                    onChange={(e) => setRemForm({ ...remForm, description: e.target.value })}
                    placeholder="Portal link, prep reminder, interviewer name..."
                  />
                </div>
                <div className="actions-inline">
                  <button type="submit" className="btn btn-primary btn-sm" disabled={remSaving}>
                    {remSaving ? "Saving..." : remForm.id ? "Update Reminder" : "Add Reminder"}
                  </button>
                  {remForm.id && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() =>
                        setRemForm({ id: null, title: "", description: "", reminder_at: "", is_completed: false })
                      }
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>
              </form>

              {remindersLoading ? (
                <div className="skeleton skeleton-box" />
              ) : reminders.length === 0 ? (
                <p className="subtitle">No reminders scheduled for this application yet.</p>
              ) : (
                <div className="jt-sub-list">
                  {reminders.map((r) => (
                    <div key={r.id} className="jt-sub-card" style={{ opacity: r.is_completed ? 0.72 : 1 }}>
                      <div className="jt-sub-card-head">
                        <div style={{ display: "flex", alignItems: "flex-start", gap: "0.55rem" }}>
                          <input
                            type="checkbox"
                            checked={Boolean(r.is_completed)}
                            onChange={() => toggleReminder(r)}
                            aria-label={`Mark ${r.title} completed`}
                            style={{ marginTop: "0.22rem" }}
                          />
                          <div>
                            <strong style={{ textDecoration: r.is_completed ? "line-through" : "none" }}>
                              {r.title}
                            </strong>
                            <div className="hint">{formatDateTime(r.reminder_at)}</div>
                            {r.description && <p style={{ margin: "0.2rem 0 0", fontSize: "0.84rem" }}>{r.description}</p>}
                          </div>
                        </div>
                        <div className="actions-inline">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() =>
                              setRemForm({
                                id: r.id,
                                title: r.title,
                                description: r.description || "",
                                reminder_at: toDatetimeLocalValue(r.reminder_at),
                                is_completed: Boolean(r.is_completed),
                              })
                            }
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn-danger-outline btn-sm"
                            onClick={() => deleteReminder(r.id)}
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : tab === "match" ? (
            <>
              <div className="jt-form-section">
                <h3>Deterministic ATS Resume Match (50 / 25 / 15 / 10)</h3>
                <p className="subtitle" style={{ fontSize: "0.84rem", marginBottom: "0.75rem" }}>
                  Scores your saved resume directly against this application&apos;s job description using the official deterministic ATS engine. AI is never used to calculate the score.
                </p>
                {resumes.length === 0 ? (
                  <p className="subtitle" style={{ fontSize: "0.86rem" }}>
                    No processed resumes found.{" "}
                    <Link to="/check">Upload a PDF/DOCX resume</Link> first.
                  </p>
                ) : (
                  <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap", alignItems: "end" }}>
                    <div className="field" style={{ flex: 1, minWidth: "220px" }}>
                      <label htmlFor="jt-match-resume">Select Saved Resume</label>
                      <select
                        id="jt-match-resume"
                        value={selectedResumeId}
                        onChange={(e) => setSelectedResumeId(e.target.value)}
                      >
                        {resumes.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.file_name} ({r.char_count} chars)
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={matching || !app.job_description}
                      onClick={runResumeMatch}
                    >
                      {matching ? "Scoring..." : "Run ATS Match"}
                    </button>
                  </div>
                )}
                {!app.job_description && (
                  <p className="jt-field-err" style={{ marginTop: "0.5rem" }}>
                    Add a job description in Edit before running Resume Match.
                  </p>
                )}
                {matchError && <div className="alert alert-error" style={{ marginTop: "0.65rem" }}>{matchError}</div>}
              </div>

              {matchResult && (
                <div className="jt-form-section" style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
                    <div>
                      <h3 style={{ margin: 0 }}>Latest Match Result</h3>
                      <span className="hint">{matchResult.file_name}</span>
                    </div>
                    <div className="actions-inline">
                      <span className={`jt-score-pill ${getScoreColorClass(matchResult.score)}`}>
                        {matchResult.score}/100
                      </span>
                      <Link to={`/result/${matchResult.id}`} className="btn btn-secondary btn-sm">
                        View Full Report &rarr;
                      </Link>
                      <Link to={`/coach?analysis=${encodeURIComponent(matchResult.id)}`} className="btn btn-secondary btn-sm">
                        Improve with AI Coach
                      </Link>
                    </div>
                  </div>
                  {matchResult.breakdown && (
                    <div className="jt-meta-pills">
                      <span className="jt-meta-pill">Keywords: {matchResult.breakdown.keywords}/50</span>
                      <span className="jt-meta-pill">Experience &amp; Projects: {matchResult.breakdown.experience_and_projects}/25</span>
                      <span className="jt-meta-pill">Sections: {matchResult.breakdown.sections}/15</span>
                      <span className="jt-meta-pill">Wording: {matchResult.breakdown.wording_and_formatting}/10</span>
                    </div>
                  )}
                  <SkillGroup title="Matched Keywords" items={matchResult.matched_keywords} tone="teal" />
                  <SkillGroup title="Missing Keywords" items={matchResult.missing_keywords} tone="amber" />
                </div>
              )}

              <div className="jt-form-section">
                <h3>Linked Match History ({linkedAnalyses.length})</h3>
                {linkedAnalyses.length === 0 ? (
                  <p className="subtitle" style={{ fontSize: "0.86rem" }}>No ATS analyses linked yet.</p>
                ) : (
                  <div className="jt-sub-list">
                    {linkedAnalyses.map((la) => (
                      <div key={la.id} className="jt-sub-card">
                        <div className="jt-sub-card-head">
                          <div>
                            <strong>{la.file_name}</strong>
                            <div className="hint">{formatDateTime(la.created_at)}</div>
                          </div>
                          <div className="actions-inline">
                            <span className={`jt-score-pill ${getScoreColorClass(la.score)}`}>
                              {la.score ?? "—"}/100
                            </span>
                            <Link to={`/result/${la.resume_analysis_id}`} className="btn btn-secondary btn-sm">
                              Open Report
                            </Link>
                            <Link to={`/coach?analysis=${encodeURIComponent(la.resume_analysis_id)}`} className="btn btn-secondary btn-sm">
                              Improve with AI Coach
                            </Link>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="jt-consent-row">
                <input
                  id="jt-ai-consent-prep"
                  type="checkbox"
                  checked={aiConsent}
                  onChange={(e) => setAiConsent(e.target.checked)}
                />
                <label htmlFor="jt-ai-consent-prep">
                  I agree to send this application&apos;s role, job description, and optional notes below to the configured AI provider (Groq) to generate honest preparation guidance.
                </label>
              </div>

              <div className="field">
                <label htmlFor="jt-prep-notes">Optional Context for AI Coach</label>
                <input
                  id="jt-prep-notes"
                  value={prepNotes}
                  onChange={(e) => setPrepNotes(e.target.value)}
                  placeholder="e.g., Interview is in 4 days; round 1 focuses on SQL and REST APIs"
                  maxLength={1500}
                />
              </div>

              <div className="jt-prep-grid">
                {AI_PREP_ACTIONS.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    className="jt-prep-btn"
                    disabled={Boolean(prepLoading)}
                    onClick={() => runAiPrep(a.id)}
                  >
                    <strong>{prepLoading === a.id ? "Generating..." : a.label}</strong>
                    <span>{a.desc}</span>
                  </button>
                ))}
              </div>

              {prepError && <div className="alert alert-error">{prepError}</div>}

              {prepOutput && (
                <div className="jt-form-section">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", marginBottom: "0.55rem", flexWrap: "wrap" }}>
                    <h3 style={{ margin: 0 }}>
                      {AI_PREP_ACTIONS.find((a) => a.id === prepOutput.action)?.label || "AI Prep Result"}
                    </h3>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => copyText(prepOutput.content || "")}
                    >
                      <IconCopy size={14} /> Copy
                    </button>
                  </div>
                  <div className="jt-ai-output">{prepOutput.content}</div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
