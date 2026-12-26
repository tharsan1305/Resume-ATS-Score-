import { useEffect, useState } from "react";
import { IconClose } from "../Icons.jsx";
import {
  APPLICATION_STATUSES,
  EMPTY_APP_FORM,
  EMPLOYMENT_TYPES,
  WORK_MODES,
  isValidDateInput,
  isValidEmail,
  validateOptionalUrl,
} from "./jobUtils.js";

function formFromApp(app) {
  if (!app) return { ...EMPTY_APP_FORM };
  return {
    company: app.company || "",
    role: app.role || "",
    status: app.status || "Saved",
    deadline: app.deadline || "",
    applied_date: app.applied_date || "",
    company_website: app.company_website || "",
    careers_url: app.careers_url || "",
    job_posting_url: app.job_posting_url || "",
    location: app.location || "",
    employment_type: app.employment_type || "",
    work_mode: app.work_mode || "",
    salary_range: app.salary_range || "",
    required_skills: app.required_skills || "",
    preferred_skills: app.preferred_skills || "",
    contact_person: app.contact_person || "",
    contact_email: app.contact_email || "",
    job_description: app.job_description || "",
    notes: app.notes || "",
  };
}

export default function JobFormModal({ open, initialApp, onSave, onClose }) {
  const [form, setForm] = useState(EMPTY_APP_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(formFromApp(initialApp));
      setFieldErrors({});
      setFormError("");
      setSaving(false);
    }
  }, [open, initialApp]);

  if (!open) return null;

  const isEdit = Boolean(initialApp?.id);

  const setField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const validate = () => {
    const errs = {};
    if (!form.company.trim()) errs.company = "Company name is required.";
    if (!form.role.trim()) errs.role = "Job role is required.";
    if (!isValidDateInput(form.deadline)) errs.deadline = "Enter a valid date (YYYY-MM-DD).";
    if (!isValidDateInput(form.applied_date)) errs.applied_date = "Enter a valid date (YYYY-MM-DD).";
    if (!isValidEmail(form.contact_email)) errs.contact_email = "Enter a valid email address.";

    for (const urlKey of ["company_website", "careers_url", "job_posting_url"]) {
      const check = validateOptionalUrl(form[urlKey]);
      if (!check.valid) errs[urlKey] = check.error;
    }

    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    setFormError("");
    if (!validate()) {
      setFormError("Please fix the highlighted fields before saving.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        company: form.company.trim(),
        role: form.role.trim(),
        deadline: form.deadline.trim() || null,
        applied_date: form.applied_date.trim() || null,
        analysis_id: initialApp?.analysis_id || null,
      };
      const result = await onSave(payload, initialApp?.id || null);
      if (!result.ok) {
        setFormError(result.error || "Could not save job application.");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="jt-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="jt-form-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="jt-modal">
        <div className="jt-modal-head">
          <div>
            <h2 id="jt-form-title">{isEdit ? "Edit Job Application" : "Add Job Application"}</h2>
            <p className="subtitle" style={{ fontSize: "0.86rem" }}>
              Track company details, links, skills, deadlines, and the full job description.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onClose}
            disabled={saving}
            aria-label="Close modal"
          >
            <IconClose size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
          <div className="jt-modal-body">
            {/* Core details */}
            <div className="jt-form-section">
              <h3>Core Details</h3>
              <div className="jt-form-grid-2" style={{ marginBottom: "0.75rem" }}>
                <div className="field">
                  <label htmlFor="jt-f-company">Company Name *</label>
                  <input
                    id="jt-f-company"
                    value={form.company}
                    onChange={(e) => setField("company", e.target.value)}
                    placeholder="e.g., Zoho, Razorpay, TCS"
                    maxLength={150}
                  />
                  {fieldErrors.company && <span className="jt-field-err">{fieldErrors.company}</span>}
                </div>
                <div className="field">
                  <label htmlFor="jt-f-role">Job Role *</label>
                  <input
                    id="jt-f-role"
                    value={form.role}
                    onChange={(e) => setField("role", e.target.value)}
                    placeholder="e.g., Backend Developer Intern"
                    maxLength={150}
                  />
                  {fieldErrors.role && <span className="jt-field-err">{fieldErrors.role}</span>}
                </div>
              </div>

              <div className="jt-form-grid-3">
                <div className="field">
                  <label htmlFor="jt-f-status">Status</label>
                  <select
                    id="jt-f-status"
                    value={form.status}
                    onChange={(e) => setField("status", e.target.value)}
                  >
                    {APPLICATION_STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="jt-f-applied">Applied Date</label>
                  <input
                    id="jt-f-applied"
                    type="date"
                    value={form.applied_date}
                    onChange={(e) => setField("applied_date", e.target.value)}
                  />
                  {fieldErrors.applied_date && <span className="jt-field-err">{fieldErrors.applied_date}</span>}
                </div>
                <div className="field">
                  <label htmlFor="jt-f-deadline">Application Deadline</label>
                  <input
                    id="jt-f-deadline"
                    type="date"
                    value={form.deadline}
                    onChange={(e) => setField("deadline", e.target.value)}
                  />
                  {fieldErrors.deadline && <span className="jt-field-err">{fieldErrors.deadline}</span>}
                </div>
              </div>
            </div>

            {/* Role Logistics */}
            <div className="jt-form-section">
              <h3>Role Details &amp; Compensation</h3>
              <div className="jt-form-grid-2" style={{ marginBottom: "0.75rem" }}>
                <div className="field">
                  <label htmlFor="jt-f-location">Location</label>
                  <input
                    id="jt-f-location"
                    value={form.location}
                    onChange={(e) => setField("location", e.target.value)}
                    placeholder="e.g., Bengaluru, Chennai, Remote"
                    maxLength={120}
                  />
                </div>
                <div className="field">
                  <label htmlFor="jt-f-salary">Salary / Stipend Range</label>
                  <input
                    id="jt-f-salary"
                    value={form.salary_range}
                    onChange={(e) => setField("salary_range", e.target.value)}
                    placeholder="e.g., ₹25,000/month or 8–12 LPA"
                    maxLength={100}
                  />
                </div>
              </div>
              <div className="jt-form-grid-2">
                <div className="field">
                  <label htmlFor="jt-f-emp">Employment Type</label>
                  <select
                    id="jt-f-emp"
                    value={form.employment_type}
                    onChange={(e) => setField("employment_type", e.target.value)}
                  >
                    <option value="">Select type...</option>
                    {EMPLOYMENT_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="jt-f-mode">Work Mode</label>
                  <select
                    id="jt-f-mode"
                    value={form.work_mode}
                    onChange={(e) => setField("work_mode", e.target.value)}
                  >
                    <option value="">Select mode...</option>
                    {WORK_MODES.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Links & Recruiter Contact */}
            <div className="jt-form-section">
              <h3>Links &amp; Recruiter Contact</h3>
              <div className="jt-form-grid-3" style={{ marginBottom: "0.75rem" }}>
                <div className="field">
                  <label htmlFor="jt-f-website">Company Website</label>
                  <input
                    id="jt-f-website"
                    type="url"
                    value={form.company_website}
                    onChange={(e) => setField("company_website", e.target.value)}
                    placeholder="https://company.com"
                  />
                  {fieldErrors.company_website && <span className="jt-field-err">{fieldErrors.company_website}</span>}
                </div>
                <div className="field">
                  <label htmlFor="jt-f-careers">Careers Page URL</label>
                  <input
                    id="jt-f-careers"
                    type="url"
                    value={form.careers_url}
                    onChange={(e) => setField("careers_url", e.target.value)}
                    placeholder="https://company.com/careers"
                  />
                  {fieldErrors.careers_url && <span className="jt-field-err">{fieldErrors.careers_url}</span>}
                </div>
                <div className="field">
                  <label htmlFor="jt-f-posting">Job Posting URL</label>
                  <input
                    id="jt-f-posting"
                    type="url"
                    value={form.job_posting_url}
                    onChange={(e) => setField("job_posting_url", e.target.value)}
                    placeholder="https://jobs.company.com/123"
                  />
                  {fieldErrors.job_posting_url && <span className="jt-field-err">{fieldErrors.job_posting_url}</span>}
                </div>
              </div>
              <div className="jt-form-grid-2">
                <div className="field">
                  <label htmlFor="jt-f-contact">Contact Person / Recruiter</label>
                  <input
                    id="jt-f-contact"
                    value={form.contact_person}
                    onChange={(e) => setField("contact_person", e.target.value)}
                    placeholder="e.g., Priya Nair (HR)"
                    maxLength={120}
                  />
                </div>
                <div className="field">
                  <label htmlFor="jt-f-email">Contact Email</label>
                  <input
                    id="jt-f-email"
                    type="email"
                    value={form.contact_email}
                    onChange={(e) => setField("contact_email", e.target.value)}
                    placeholder="recruiter@company.com"
                  />
                  {fieldErrors.contact_email && <span className="jt-field-err">{fieldErrors.contact_email}</span>}
                </div>
              </div>
            </div>

            {/* Skills, JD & Notes */}
            <div className="jt-form-section">
              <h3>Skills, Job Description &amp; Quick Notes</h3>
              <div className="jt-form-grid-2" style={{ marginBottom: "0.75rem" }}>
                <div className="field">
                  <label htmlFor="jt-f-req">Required Skills (comma-separated)</label>
                  <input
                    id="jt-f-req"
                    value={form.required_skills}
                    onChange={(e) => setField("required_skills", e.target.value)}
                    placeholder="Rust, PostgreSQL, REST API, Docker"
                  />
                </div>
                <div className="field">
                  <label htmlFor="jt-f-pref">Preferred Skills (comma-separated)</label>
                  <input
                    id="jt-f-pref"
                    value={form.preferred_skills}
                    onChange={(e) => setField("preferred_skills", e.target.value)}
                    placeholder="AWS, Kubernetes, GraphQL"
                  />
                </div>
              </div>
              <div className="field" style={{ marginBottom: "0.75rem" }}>
                <label htmlFor="jt-f-jd">Job Description</label>
                <textarea
                  id="jt-f-jd"
                  rows={5}
                  value={form.job_description}
                  onChange={(e) => setField("job_description", e.target.value)}
                  placeholder="Paste the full job description here to enable deterministic Resume Match & AI JD Analysis..."
                />
              </div>
              <div className="field">
                <label htmlFor="jt-f-notes">Summary Notes</label>
                <textarea
                  id="jt-f-notes"
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setField("notes", e.target.value)}
                  placeholder="Referral details, application portal ID, quick reminder..."
                />
              </div>
            </div>

            {formError && <div className="alert alert-error">{formError}</div>}
          </div>

          <div className="jt-modal-foot">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={saving}
              onClick={() => {
                setForm({ ...EMPTY_APP_FORM });
                setFieldErrors({});
                setFormError("");
              }}
            >
              Clear Form
            </button>
            <button type="button" className="btn btn-secondary" disabled={saving} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? "Saving..." : isEdit ? "Save Changes" : "Add Application"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
