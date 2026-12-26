import { useEffect, useState } from "react";
import { useToast } from "../../context/ToastContext.jsx";
import { apiRequest, friendlyError } from "../../lib/api.js";
import {
  APPLICATION_STATUSES,
  EMPLOYMENT_TYPES,
  SOURCE_PLATFORMS,
  WORK_MODES,
  getSafeHref,
} from "./jobUtils.js";

const INITIAL_FIELDS = {
  company: "",
  role: "",
  external_job_id: "",
  source_platform: "Manual",
  job_posting_url: "",
  location: "",
  employment_type: "",
  work_mode: "",
  status: "Saved",
  deadline: "",
  experience_requirements: "",
  required_skills: "",
  job_description: "",
  notes: "",
};

export default function ImportApplicationModal({
  open,
  token,
  onClose,
  onImported,
  onOpenExisting,
}) {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState("url"); // "url" | "manual" | "email"
  const [urlInput, setUrlInput] = useState("");
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [fallbackNotice, setFallbackNotice] = useState("");
  const [previewReady, setPreviewReady] = useState(false);
  const [duplicateInfo, setDuplicateInfo] = useState(null);
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [fields, setFields] = useState(INITIAL_FIELDS);

  useEffect(() => {
    if (!open) return;
    setActiveTab("url");
    setUrlInput("");
    setExtracting(false);
    setSaving(false);
    setError("");
    setFallbackNotice("");
    setPreviewReady(false);
    setDuplicateInfo(null);
    setAllowDuplicate(false);
    setFields(INITIAL_FIELDS);
  }, [open]);

  if (!open) return null;

  const updateField = (key, value) => {
    setFields((prev) => ({ ...prev, [key]: value }));
  };

  const handleExtractUrl = async (e) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setError("Please paste a public job posting URL.");
      return;
    }

    setExtracting(true);
    setError("");
    setFallbackNotice("");
    setPreviewReady(false);
    setDuplicateInfo(null);
    setAllowDuplicate(false);

    try {
      const res = await apiRequest("/api/applications/import", {
        method: "POST",
        token,
        body: { method: "url", url: trimmed, save: false },
      });

      if (!res.ok) {
        setError(friendlyError(res.data?.error, "Could not inspect the job URL."));
        return;
      }

      const payload = res.data || {};
      if (payload.fallback_to_manual || !payload.ok) {
        setFallbackNotice(
          payload.message ||
            "Could not extract job details automatically. Please continue in Manual Entry."
        );
        setFields((prev) => ({
          ...prev,
          job_posting_url: payload.job_posting_url || trimmed,
          source_platform: payload.platform || "Company Portal",
        }));
        return;
      }

      const ext = payload.extracted || {};
      setFields({
        ...INITIAL_FIELDS,
        company: ext.company || "",
        role: ext.role || "",
        external_job_id: ext.external_job_id || "",
        source_platform: ext.source_platform || payload.platform || "Company Portal",
        job_posting_url: ext.job_posting_url || trimmed,
        location: ext.location || "",
        employment_type: ext.employment_type || "",
        experience_requirements: ext.experience_requirements || "",
        required_skills: ext.required_skills || "",
        job_description: ext.job_description || "",
        status: "Saved",
      });
      setPreviewReady(true);
      if (payload.duplicate_found) {
        setDuplicateInfo({
          id: payload.duplicate_app_id,
          message: payload.message || "A matching application already exists in your tracker.",
        });
      }
    } catch (err) {
      setError(friendlyError(err?.message, "Could not inspect the job URL."));
    } finally {
      setExtracting(false);
    }
  };

  const handleSave = async (e, importMethod) => {
    e.preventDefault();
    if (!fields.company.trim() || !fields.role.trim()) {
      setError("Company name and job role are required.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const res = await apiRequest("/api/applications/import", {
        method: "POST",
        token,
        body: {
          method: importMethod,
          save: true,
          allow_duplicate: allowDuplicate,
          ...fields,
        },
      });
      if (!res.ok) {
        if (res.status === 409 && res.data?.duplicate_found) {
          setDuplicateInfo({
            id: res.data.duplicate_app_id,
            message:
              res.data.error || "A matching application already exists in your tracker.",
          });
          setError("Duplicate application detected. Check 'Save anyway' if you want a separate entry.");
        } else {
          setError(friendlyError(res.data?.error, "Could not save imported application."));
        }
        return;
      }
      showToast("Application imported to tracker.", "success");
      onImported(res.data?.application);
      onClose();
    } catch (err) {
      setError(friendlyError(err?.message, "Could not save imported application."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="jt-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="jt-import-title"
    >
      <div className="jt-modal is-wide">
        <div className="jt-modal-head">
          <div>
            <h2 id="jt-import-title" className="jt-modal-title">
              Import External Job Application
            </h2>
            <p className="jt-modal-sub">
              Import from a public job URL or add manually. External portals are never submitted automatically.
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

        <div className="jt-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "url"}
            className={`jt-tab ${activeTab === "url" ? "is-active" : ""}`}
            onClick={() => {
              setActiveTab("url");
              setError("");
            }}
          >
            1. Paste Job URL
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "manual"}
            className={`jt-tab ${activeTab === "manual" ? "is-active" : ""}`}
            onClick={() => {
              setActiveTab("manual");
              setError("");
            }}
          >
            2. Manual Entry
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "email"}
            className={`jt-tab ${activeTab === "email" ? "is-active" : ""}`}
            onClick={() => {
              setActiveTab("email");
              setError("");
            }}
          >
            3. Import from Email (Coming Soon)
          </button>
        </div>

        <div className="jt-modal-body">
          {error && <div className="jt-alert jt-alert-error">{error}</div>}

          {activeTab === "url" && (
            <div>
              <form onSubmit={handleExtractUrl} className="jt-import-url-bar">
                <input
                  type="url"
                  className="jt-input"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://www.amazon.jobs/en/jobs/... or company careers URL"
                  required
                />
                <button type="submit" className="btn btn-primary" disabled={extracting}>
                  {extracting ? "Extracting..." : "Extract Job Details"}
                </button>
              </form>

              {fallbackNotice && (
                <div className="jt-alert jt-alert-warning" style={{ marginTop: "0.75rem" }}>
                  <p style={{ margin: 0 }}>{fallbackNotice}</p>
                  <div style={{ marginTop: "0.6rem" }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setActiveTab("manual")}
                    >
                      Continue in Manual Entry
                    </button>
                  </div>
                </div>
              )}

              {duplicateInfo && (
                <div className="jt-alert jt-alert-warning" style={{ marginTop: "0.75rem" }}>
                  <p style={{ margin: 0 }}>{duplicateInfo.message}</p>
                  <div className="jt-duplicate-actions">
                    {duplicateInfo.id && onOpenExisting && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          onClose();
                          onOpenExisting(duplicateInfo.id);
                        }}
                      >
                        View Existing Application
                      </button>
                    )}
                    <label className="jt-checkbox-inline">
                      <input
                        type="checkbox"
                        checked={allowDuplicate}
                        onChange={(e) => setAllowDuplicate(e.target.checked)}
                      />
                      <span>Save anyway (allow duplicate)</span>
                    </label>
                  </div>
                </div>
              )}

              {previewReady && (
                <form
                  onSubmit={(e) => handleSave(e, "url")}
                  className="jt-form-grid-2"
                  style={{ marginTop: "1rem" }}
                >
                  <div className="jt-field">
                    <label>Company *</label>
                    <input
                      className="jt-input"
                      value={fields.company}
                      onChange={(e) => updateField("company", e.target.value)}
                      required
                    />
                  </div>
                  <div className="jt-field">
                    <label>Role *</label>
                    <input
                      className="jt-input"
                      value={fields.role}
                      onChange={(e) => updateField("role", e.target.value)}
                      required
                    />
                  </div>
                  <div className="jt-field">
                    <label>Source Platform</label>
                    <select
                      className="jt-input"
                      value={fields.source_platform}
                      onChange={(e) => updateField("source_platform", e.target.value)}
                    >
                      {SOURCE_PLATFORMS.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="jt-field">
                    <label>External Job ID</label>
                    <input
                      className="jt-input"
                      value={fields.external_job_id}
                      onChange={(e) => updateField("external_job_id", e.target.value)}
                    />
                  </div>
                  <div className="jt-field">
                    <label>Location</label>
                    <input
                      className="jt-input"
                      value={fields.location}
                      onChange={(e) => updateField("location", e.target.value)}
                    />
                  </div>
                  <div className="jt-field">
                    <label>Initial Status</label>
                    <select
                      className="jt-input"
                      value={fields.status}
                      onChange={(e) => updateField("status", e.target.value)}
                    >
                      {APPLICATION_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="jt-field jt-field-full">
                    <label>Required Skills</label>
                    <input
                      className="jt-input"
                      value={fields.required_skills}
                      onChange={(e) => updateField("required_skills", e.target.value)}
                    />
                  </div>
                  <div className="jt-field jt-field-full">
                    <label>Experience Requirements</label>
                    <input
                      className="jt-input"
                      value={fields.experience_requirements}
                      onChange={(e) => updateField("experience_requirements", e.target.value)}
                    />
                  </div>
                  <div className="jt-field jt-field-full">
                    <label>Job Description</label>
                    <textarea
                      className="jt-textarea"
                      rows={4}
                      value={fields.job_description}
                      onChange={(e) => updateField("job_description", e.target.value)}
                    />
                  </div>
                  <div className="jt-modal-foot jt-field-full">
                    {getSafeHref(fields.job_posting_url) && (
                      <a
                        href={getSafeHref(fields.job_posting_url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-secondary"
                      >
                        Open External Posting ↗
                      </a>
                    )}
                    <button type="button" className="btn btn-secondary" onClick={onClose}>
                      Cancel
                    </button>
                    <button type="submit" className="btn btn-primary" disabled={saving}>
                      {saving ? "Saving..." : "Save to Tracker"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {activeTab === "manual" && (
            <form onSubmit={(e) => handleSave(e, "manual")} className="jt-form-grid-2">
              {duplicateInfo && (
                <div className="jt-alert jt-alert-warning jt-field-full">
                  <p style={{ margin: 0 }}>{duplicateInfo.message}</p>
                  <label className="jt-checkbox-inline" style={{ marginTop: "0.4rem" }}>
                    <input
                      type="checkbox"
                      checked={allowDuplicate}
                      onChange={(e) => setAllowDuplicate(e.target.checked)}
                    />
                    <span>Save anyway (allow duplicate)</span>
                  </label>
                </div>
              )}

              <div className="jt-field">
                <label>Company *</label>
                <input
                  className="jt-input"
                  value={fields.company}
                  onChange={(e) => updateField("company", e.target.value)}
                  required
                />
              </div>
              <div className="jt-field">
                <label>Role *</label>
                <input
                  className="jt-input"
                  value={fields.role}
                  onChange={(e) => updateField("role", e.target.value)}
                  required
                />
              </div>
              <div className="jt-field">
                <label>Source Platform</label>
                <select
                  className="jt-input"
                  value={fields.source_platform}
                  onChange={(e) => updateField("source_platform", e.target.value)}
                >
                  {SOURCE_PLATFORMS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div className="jt-field">
                <label>External Job ID</label>
                <input
                  className="jt-input"
                  value={fields.external_job_id}
                  onChange={(e) => updateField("external_job_id", e.target.value)}
                  placeholder="e.g. R-2849101"
                />
              </div>
              <div className="jt-field jt-field-full">
                <label>Job Posting URL</label>
                <input
                  type="url"
                  className="jt-input"
                  value={fields.job_posting_url}
                  onChange={(e) => updateField("job_posting_url", e.target.value)}
                  placeholder="https://..."
                />
              </div>
              <div className="jt-field">
                <label>Location</label>
                <input
                  className="jt-input"
                  value={fields.location}
                  onChange={(e) => updateField("location", e.target.value)}
                />
              </div>
              <div className="jt-field">
                <label>Employment Type</label>
                <select
                  className="jt-input"
                  value={fields.employment_type}
                  onChange={(e) => updateField("employment_type", e.target.value)}
                >
                  <option value="">Select type</option>
                  {EMPLOYMENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div className="jt-field">
                <label>Work Mode</label>
                <select
                  className="jt-input"
                  value={fields.work_mode}
                  onChange={(e) => updateField("work_mode", e.target.value)}
                >
                  <option value="">Select mode</option>
                  {WORK_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div className="jt-field">
                <label>Status</label>
                <select
                  className="jt-input"
                  value={fields.status}
                  onChange={(e) => updateField("status", e.target.value)}
                >
                  {APPLICATION_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div className="jt-field jt-field-full">
                <label>Experience Requirements</label>
                <input
                  className="jt-input"
                  value={fields.experience_requirements}
                  onChange={(e) => updateField("experience_requirements", e.target.value)}
                  placeholder="e.g. 0-2 years, Bachelor's in CS"
                />
              </div>
              <div className="jt-field jt-field-full">
                <label>Required Skills</label>
                <input
                  className="jt-input"
                  value={fields.required_skills}
                  onChange={(e) => updateField("required_skills", e.target.value)}
                  placeholder="Comma-separated skills"
                />
              </div>
              <div className="jt-field jt-field-full">
                <label>Job Description</label>
                <textarea
                  className="jt-textarea"
                  rows={4}
                  value={fields.job_description}
                  onChange={(e) => updateField("job_description", e.target.value)}
                />
              </div>
              <div className="jt-modal-foot jt-field-full">
                <button type="button" className="btn btn-secondary" onClick={onClose}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? "Saving..." : "Save Application"}
                </button>
              </div>
            </form>
          )}

          {activeTab === "email" && (
            <div className="jt-coming-soon-card">
              <h3>Email Import — Coming Soon / Not Configured</h3>
              <p>
                Automatic import from Gmail or Outlook confirmation emails requires OAuth read-only
                integration, which is not configured on this server yet.
              </p>
              <p>
                For your security, this tracker <strong>never</strong> asks for your email or job
                portal passwords.
              </p>
              <div className="jt-coming-soon-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setActiveTab("url")}
                >
                  Use Paste Job URL
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setActiveTab("manual")}
                >
                  Use Manual Entry
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
