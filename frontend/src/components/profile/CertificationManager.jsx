import { useState } from "react";
import ConfirmModal from "../ConfirmModal.jsx";
import { getSafeHref, validateOptionalUrl } from "./profileUtils.js";

const EMPTY_FORM = {
  certification_name: "",
  issuing_organization: "",
  issue_date: "",
  expiry_date: "",
  credential_id: "",
  credential_url: "",
};

export default function CertificationManager({ certifications, onCreate, onUpdate, onDelete }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const openNew = () => {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setError("");
    setShowForm(true);
  };

  const openEdit = (cert) => {
    setForm({
      certification_name: cert.certification_name || "",
      issuing_organization: cert.issuing_organization || "",
      issue_date: cert.issue_date || "",
      expiry_date: cert.expiry_date || "",
      credential_id: cert.credential_id || "",
      credential_url: cert.credential_url || "",
    });
    setEditingId(cert.id);
    setError("");
    setShowForm(true);
  };

  const closeForm = () => {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setError("");
    setShowForm(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!form.certification_name.trim()) return setError("Please enter the certification name.");
    if (!form.issuing_organization.trim()) return setError("Please enter the issuing organization.");
    if (!form.issue_date.trim()) return setError("Please enter the issue date.");

    const urlCheck = validateOptionalUrl(form.credential_url);
    if (!urlCheck.valid) return setError(urlCheck.error);

    const payload = {
      certification_name: form.certification_name.trim(),
      issuing_organization: form.issuing_organization.trim(),
      issue_date: form.issue_date.trim(),
      expiry_date: form.expiry_date.trim() || null,
      credential_id: form.credential_id.trim() || null,
      credential_url: urlCheck.url || null,
    };

    setSaving(true);
    try {
      const res = editingId ? await onUpdate(editingId, payload) : await onCreate(payload);
      if (res?.error) {
        setError(res.error);
      } else {
        closeForm();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await onDelete(confirmDelete.id);
      setConfirmDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="card">
      <div className="profile-card-head-row">
        <div>
          <h2>Certifications</h2>
          <p className="subtitle">Record verified certificates, courses, and credentials.</p>
        </div>
        {!showForm && (
          <button type="button" className="btn-primary" onClick={openNew}>
            + Add Certification
          </button>
        )}
      </div>

      {showForm && (
        <form className="stacked-form profile-subform" onSubmit={handleSubmit}>
          <h3>{editingId ? "Edit Certification" : "Add Certification"}</h3>
          {error && (
            <div className="alert alert-error" role="alert">
              {error}
            </div>
          )}

          <div className="input-grid">
            <div className="field">
              <label htmlFor="cert-name">Certification Name</label>
              <input
                id="cert-name"
                type="text"
                maxLength={160}
                placeholder="e.g., AWS Certified Cloud Practitioner"
                value={form.certification_name}
                onChange={(e) => setForm((p) => ({ ...p, certification_name: e.target.value }))}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="cert-org">Issuing Organization</label>
              <input
                id="cert-org"
                type="text"
                maxLength={160}
                placeholder="e.g., Amazon Web Services, Coursera"
                value={form.issuing_organization}
                onChange={(e) => setForm((p) => ({ ...p, issuing_organization: e.target.value }))}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="cert-issue">Issue Date</label>
              <input
                id="cert-issue"
                type="text"
                maxLength={40}
                placeholder="e.g., Mar 2025 or 2025-03"
                value={form.issue_date}
                onChange={(e) => setForm((p) => ({ ...p, issue_date: e.target.value }))}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="cert-expiry">Expiry Date (optional)</label>
              <input
                id="cert-expiry"
                type="text"
                maxLength={40}
                placeholder="e.g., Mar 2028 or Does not expire"
                value={form.expiry_date}
                onChange={(e) => setForm((p) => ({ ...p, expiry_date: e.target.value }))}
              />
            </div>
            <div className="field">
              <label htmlFor="cert-id">Credential ID (optional)</label>
              <input
                id="cert-id"
                type="text"
                maxLength={120}
                placeholder="e.g., ABC-123456"
                value={form.credential_id}
                onChange={(e) => setForm((p) => ({ ...p, credential_id: e.target.value }))}
              />
            </div>
            <div className="field">
              <label htmlFor="cert-url">Credential URL (optional)</label>
              <input
                id="cert-url"
                type="url"
                maxLength={300}
                placeholder="https://www.credly.com/badges/..."
                value={form.credential_url}
                onChange={(e) => setForm((p) => ({ ...p, credential_url: e.target.value }))}
              />
            </div>
          </div>

          <div className="actions">
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? "Saving..." : editingId ? "Save Changes" : "Add Certification"}
            </button>
            <button type="button" className="btn-secondary" disabled={saving} onClick={closeForm}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="profile-items-list">
        {(certifications || []).length === 0 ? (
          <div className="empty-state profile-empty">
            <p className="subtitle">No certifications added yet. Click &ldquo;Add Certification&rdquo; to save your credentials.</p>
          </div>
        ) : (
          certifications.map((cert) => {
            const safeUrl = getSafeHref(cert.credential_url);
            return (
              <article key={cert.id} className="profile-item-card">
                <div className="profile-item-main">
                  <h3>{cert.certification_name}</h3>
                  <p className="subtitle">{cert.issuing_organization}</p>
                  <p className="hint">
                    Issued: {cert.issue_date}
                    {cert.expiry_date ? ` · Expires: ${cert.expiry_date}` : ""}
                    {cert.credential_id ? ` · ID: ${cert.credential_id}` : ""}
                  </p>
                  {safeUrl && (
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="profile-open-link"
                    >
                      Verify Credential <span aria-hidden="true">↗</span>
                    </a>
                  )}
                </div>
                <div className="profile-item-actions">
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    aria-label={`Edit ${cert.certification_name}`}
                    onClick={() => openEdit(cert)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn-danger btn-sm"
                    aria-label={`Delete ${cert.certification_name}`}
                    onClick={() => setConfirmDelete(cert)}
                  >
                    Delete
                  </button>
                </div>
              </article>
            );
          })
        )}
      </div>

      <ConfirmModal
        open={Boolean(confirmDelete)}
        title="Delete certification?"
        message={`Remove "${confirmDelete?.certification_name || ""}" from your profile?`}
        confirmLabel="Delete"
        danger
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </section>
  );
}
