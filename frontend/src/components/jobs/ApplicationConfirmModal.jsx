import { useEffect, useState } from "react";
import { useToast } from "../../context/ToastContext.jsx";
import { apiRequest, friendlyError } from "../../lib/api.js";
import { APPLICATION_STATUSES, isValidDateInput } from "./jobUtils.js";

function todayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default function ApplicationConfirmModal({
  open,
  application,
  token,
  onClose,
  onConfirmed,
}) {
  const { showToast } = useToast();
  const [submitted, setSubmitted] = useState(true);
  const [appliedDate, setAppliedDate] = useState(todayIsoDate());
  const [confirmationRef, setConfirmationRef] = useState("");
  const [resumeId, setResumeId] = useState("");
  const [status, setStatus] = useState("Applied");
  const [notes, setNotes] = useState("");
  const [resumes, setResumes] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open || !application) return;
    const isSub = application.application_submitted || application.status !== "Saved";
    setSubmitted(true);
    setAppliedDate(application.applied_date || todayIsoDate());
    setConfirmationRef(application.confirmation_ref || "");
    setResumeId(application.resume_used_id || "");
    setStatus(isSub && application.status !== "Saved" ? application.status : "Applied");
    setNotes(application.notes || "");
    setError("");
  }, [open, application]);

  useEffect(() => {
    if (!open || !token) return;
    let cancelled = false;
    apiRequest("/api/resumes", { token })
      .then((res) => {
        if (!cancelled && res.ok) {
          const list = Array.isArray(res.data) ? res.data : res.data?.resumes || [];
          setResumes(list);
        }
      })
      .catch(() => {
        if (!cancelled) setResumes([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, token]);

  if (!open || !application) return null;

  const handleSubmittedChange = (val) => {
    setSubmitted(val);
    if (val && status === "Saved") {
      setStatus("Applied");
      if (!appliedDate) setAppliedDate(todayIsoDate());
    } else if (!val && status === "Applied") {
      setStatus("Saved");
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (appliedDate && !isValidDateInput(appliedDate)) {
      setError("Application date must be in YYYY-MM-DD format.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const res = await apiRequest(`/api/applications/${application.id}/confirm`, {
        method: "POST",
        token,
        body: {
          submitted,
          applied_date: appliedDate.trim() || null,
          confirmation_ref: confirmationRef.trim(),
          resume_id: resumeId || null,
          status,
          notes: notes.trim(),
        },
      });
      if (!res.ok) {
        setError(friendlyError(res.data?.error, "Could not confirm application."));
        return;
      }
      showToast(
        submitted
          ? "External application submission confirmed."
          : "Application confirmation updated.",
        "success"
      );
      onConfirmed(res.data);
      onClose();
    } catch (err) {
      setError(friendlyError(err?.message, "Could not confirm application."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="jt-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="jt-confirm-title"
    >
      <div className="jt-modal">
        <div className="jt-modal-header">
          <div>
            <h2 id="jt-confirm-title" className="jt-modal-title">
              Confirm External Application
            </h2>
            <p className="jt-modal-sub">
              {application.company} — {application.role}
            </p>
          </div>
          <button
            type="button"
            className="jt-icon-close"
            onClick={onClose}
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="jt-modal-body">
          {error && <div className="jt-alert jt-alert-error">{error}</div>}

          <div className="jt-field">
            <label>Application submitted?</label>
            <div className="jt-radio-row">
              <label className="jt-radio-pill">
                <input
                  type="radio"
                  name="submitted"
                  checked={submitted === true}
                  onChange={() => handleSubmittedChange(true)}
                />
                <span>Yes, I submitted it</span>
              </label>
              <label className="jt-radio-pill">
                <input
                  type="radio"
                  name="submitted"
                  checked={submitted === false}
                  onChange={() => handleSubmittedChange(false)}
                />
                <span>Not yet (Saved)</span>
              </label>
            </div>
          </div>

          <div className="jt-form-grid" style={{ marginTop: "0.75rem" }}>
            <div className="jt-field">
              <label>Application Date</label>
              <input
                type="date"
                className="jt-input"
                value={appliedDate}
                onChange={(e) => setAppliedDate(e.target.value)}
              />
            </div>

            <div className="jt-field">
              <label>Status</label>
              <select
                className="jt-input"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                {APPLICATION_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="jt-field jt-field-full">
              <label>Confirmation / Reference ID</label>
              <input
                className="jt-input"
                value={confirmationRef}
                onChange={(e) => setConfirmationRef(e.target.value)}
                placeholder="e.g. REQ-2026-9941 or portal confirmation code"
              />
            </div>

            <div className="jt-field jt-field-full">
              <label>Resume Used</label>
              <select
                className="jt-input"
                value={resumeId}
                onChange={(e) => setResumeId(e.target.value)}
              >
                <option value="">-- Optional: Select saved resume --</option>
                {resumes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.file_name}
                  </option>
                ))}
              </select>
            </div>

            <div className="jt-field jt-field-full">
              <label>Notes</label>
              <textarea
                className="jt-textarea"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Any submission notes or referral details..."
              />
            </div>
          </div>

          <div className="jt-modal-footer">
            <button type="button" className="btn btn-outline" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? "Saving..." : "Confirm & Save"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
