import { useState } from "react";
import ConfirmModal from "../ConfirmModal.jsx";

const EMPTY_FORM = {
  organization: "",
  role: "",
  description: "",
  start_date: "",
  end_date: "",
  is_current: false,
};

export default function ExperienceManager({ experiences, onCreate, onUpdate, onDelete }) {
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

  const openEdit = (exp) => {
    setForm({
      organization: exp.organization || "",
      role: exp.role || "",
      description: exp.description || "",
      start_date: exp.start_date || "",
      end_date: exp.end_date || "",
      is_current: Boolean(exp.is_current),
    });
    setEditingId(exp.id);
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

    if (!form.organization.trim()) return setError("Please enter the organization name.");
    if (!form.role.trim()) return setError("Please enter your role or title.");
    if (!form.start_date.trim()) return setError("Please enter the start date.");

    const payload = {
      organization: form.organization.trim(),
      role: form.role.trim(),
      description: form.description.trim(),
      start_date: form.start_date.trim(),
      end_date: form.is_current ? null : form.end_date.trim() || null,
      is_current: Boolean(form.is_current),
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
          <h2>Experience</h2>
          <p className="subtitle">Add internships, part-time roles, research assistantships, or club leadership.</p>
        </div>
        {!showForm && (
          <button type="button" className="btn-primary" onClick={openNew}>
            + Add Experience
          </button>
        )}
      </div>

      {showForm && (
        <form className="stacked-form profile-subform" onSubmit={handleSubmit}>
          <h3>{editingId ? "Edit Experience" : "Add Experience"}</h3>
          {error && (
            <div className="alert alert-error" role="alert">
              {error}
            </div>
          )}

          <div className="input-grid">
            <div className="field">
              <label htmlFor="exp-org">Organization / Company</label>
              <input
                id="exp-org"
                type="text"
                maxLength={160}
                placeholder="e.g., Acme Tech Labs"
                value={form.organization}
                onChange={(e) => setForm((p) => ({ ...p, organization: e.target.value }))}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="exp-role">Role / Title</label>
              <input
                id="exp-role"
                type="text"
                maxLength={120}
                placeholder="e.g., Software Engineering Intern"
                value={form.role}
                onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="exp-start">Start Date</label>
              <input
                id="exp-start"
                type="text"
                maxLength={40}
                placeholder="e.g., May 2025"
                value={form.start_date}
                onChange={(e) => setForm((p) => ({ ...p, start_date: e.target.value }))}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="exp-end">End Date</label>
              <input
                id="exp-end"
                type="text"
                maxLength={40}
                placeholder={form.is_current ? "Present" : "e.g., Jul 2025"}
                value={form.is_current ? "" : form.end_date}
                disabled={form.is_current}
                onChange={(e) => setForm((p) => ({ ...p, end_date: e.target.value }))}
              />
            </div>
          </div>

          <label className="profile-checkbox-row">
            <input
              type="checkbox"
              checked={form.is_current}
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  is_current: e.target.checked,
                  end_date: e.target.checked ? "" : p.end_date,
                }))
              }
            />
            <span>Currently working in this role</span>
          </label>

          <div className="field">
            <label htmlFor="exp-desc">Description</label>
            <textarea
              id="exp-desc"
              rows={4}
              maxLength={2500}
              placeholder="Describe your responsibilities, technologies used, and key contributions."
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            />
          </div>

          <div className="actions">
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? "Saving..." : editingId ? "Save Changes" : "Add Experience"}
            </button>
            <button type="button" className="btn-secondary" disabled={saving} onClick={closeForm}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="profile-items-list">
        {(experiences || []).length === 0 ? (
          <div className="empty-state profile-empty">
            <p className="subtitle">No experience entries added yet. Internships, freelance work, and campus roles belong here.</p>
          </div>
        ) : (
          experiences.map((exp) => (
            <article key={exp.id} className="profile-item-card">
              <div className="profile-item-main">
                <div className="profile-item-title-row">
                  <h3>{exp.role}</h3>
                  {exp.is_current && <span className="badge badge-teal">Current</span>}
                </div>
                <p className="subtitle">{exp.organization}</p>
                <p className="hint">
                  {exp.start_date} – {exp.is_current ? "Present" : exp.end_date || "Not specified"}
                </p>
                {exp.description && <p className="profile-item-desc">{exp.description}</p>}
              </div>
              <div className="profile-item-actions">
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  aria-label={`Edit ${exp.role} at ${exp.organization}`}
                  onClick={() => openEdit(exp)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="btn-danger btn-sm"
                  aria-label={`Delete ${exp.role} at ${exp.organization}`}
                  onClick={() => setConfirmDelete(exp)}
                >
                  Delete
                </button>
              </div>
            </article>
          ))
        )}
      </div>

      <ConfirmModal
        open={Boolean(confirmDelete)}
        title="Delete experience entry?"
        message={`Remove "${confirmDelete?.role || ""} at ${confirmDelete?.organization || ""}" from your profile?`}
        confirmLabel="Delete"
        danger
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </section>
  );
}
