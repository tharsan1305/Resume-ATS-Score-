import { useState } from "react";
import ConfirmModal from "../ConfirmModal.jsx";
import { PROJECT_STATUSES, getSafeHref, validateOptionalUrl } from "./profileUtils.js";

const EMPTY_FORM = {
  project_name: "",
  description: "",
  technologies: "",
  github_url: "",
  demo_url: "",
  start_date: "",
  end_date: "",
  status: "Completed",
};

export default function ProjectManager({ projects, onCreate, onUpdate, onDelete }) {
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

  const openEdit = (proj) => {
    setForm({
      project_name: proj.project_name || "",
      description: proj.description || "",
      technologies: proj.technologies || "",
      github_url: proj.github_url || "",
      demo_url: proj.demo_url || "",
      start_date: proj.start_date || "",
      end_date: proj.end_date || "",
      status: proj.status || "Completed",
    });
    setEditingId(proj.id);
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

    if (!form.project_name.trim()) return setError("Please enter a project name.");

    const ghCheck = validateOptionalUrl(form.github_url);
    if (!ghCheck.valid) return setError(`GitHub URL: ${ghCheck.error}`);

    const demoCheck = validateOptionalUrl(form.demo_url);
    if (!demoCheck.valid) return setError(`Live Demo URL: ${demoCheck.error}`);

    const payload = {
      project_name: form.project_name.trim(),
      description: form.description.trim(),
      technologies: form.technologies.trim(),
      github_url: ghCheck.url || null,
      demo_url: demoCheck.url || null,
      start_date: form.start_date.trim() || null,
      end_date: form.end_date.trim() || null,
      status: form.status || "Completed",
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
          <h2>Projects</h2>
          <p className="subtitle">Highlight academic, hackathon, and personal software projects.</p>
        </div>
        {!showForm && (
          <button type="button" className="btn-primary" onClick={openNew}>
            + Add Project
          </button>
        )}
      </div>

      {showForm && (
        <form className="stacked-form profile-subform" onSubmit={handleSubmit}>
          <h3>{editingId ? "Edit Project" : "Add Project"}</h3>
          {error && (
            <div className="alert alert-error" role="alert">
              {error}
            </div>
          )}

          <div className="input-grid">
            <div className="field">
              <label htmlFor="proj-name">Project Name</label>
              <input
                id="proj-name"
                type="text"
                maxLength={140}
                placeholder="e.g., Smart Attendance Portal"
                value={form.project_name}
                onChange={(e) => setForm((p) => ({ ...p, project_name: e.target.value }))}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="proj-status">Status</label>
              <select
                id="proj-status"
                value={form.status}
                onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
              >
                {PROJECT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="proj-tech">Technologies Used</label>
              <input
                id="proj-tech"
                type="text"
                maxLength={400}
                placeholder="e.g., React, Rust, PostgreSQL, Docker"
                value={form.technologies}
                onChange={(e) => setForm((p) => ({ ...p, technologies: e.target.value }))}
              />
            </div>

            <div className="field">
              <label htmlFor="proj-github">GitHub Repository URL (optional)</label>
              <input
                id="proj-github"
                type="url"
                maxLength={300}
                placeholder="https://github.com/username/repo"
                value={form.github_url}
                onChange={(e) => setForm((p) => ({ ...p, github_url: e.target.value }))}
              />
            </div>

            <div className="field">
              <label htmlFor="proj-demo">Live Demo URL (optional)</label>
              <input
                id="proj-demo"
                type="url"
                maxLength={300}
                placeholder="https://my-project.vercel.app"
                value={form.demo_url}
                onChange={(e) => setForm((p) => ({ ...p, demo_url: e.target.value }))}
              />
            </div>

            <div className="field">
              <label htmlFor="proj-start">Start Date (optional)</label>
              <input
                id="proj-start"
                type="text"
                maxLength={40}
                placeholder="e.g., Jan 2025"
                value={form.start_date}
                onChange={(e) => setForm((p) => ({ ...p, start_date: e.target.value }))}
              />
            </div>

            <div className="field">
              <label htmlFor="proj-end">End Date (optional)</label>
              <input
                id="proj-end"
                type="text"
                maxLength={40}
                placeholder="e.g., Apr 2025 or Ongoing"
                value={form.end_date}
                onChange={(e) => setForm((p) => ({ ...p, end_date: e.target.value }))}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="proj-desc">Description</label>
            <textarea
              id="proj-desc"
              rows={4}
              maxLength={2500}
              placeholder="Summarize what the project solves, your role, and measurable outcomes (if any)."
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            />
          </div>

          <div className="actions">
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? "Saving..." : editingId ? "Save Changes" : "Add Project"}
            </button>
            <button type="button" className="btn-secondary" disabled={saving} onClick={closeForm}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="profile-items-list">
        {(projects || []).length === 0 ? (
          <div className="empty-state profile-empty">
            <p className="subtitle">No projects added yet. Showcase your strongest technical builds here.</p>
          </div>
        ) : (
          projects.map((proj) => {
            const ghHref = getSafeHref(proj.github_url);
            const demoHref = getSafeHref(proj.demo_url);
            const techList = (proj.technologies || "")
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean);
            return (
              <article key={proj.id} className="profile-item-card">
                <div className="profile-item-main">
                  <div className="profile-item-title-row">
                    <h3>{proj.project_name}</h3>
                    <span className={`badge ${proj.status === "Completed" ? "badge-teal" : "badge-indigo"}`}>
                      {proj.status}
                    </span>
                  </div>
                  {(proj.start_date || proj.end_date) && (
                    <p className="hint">
                      {proj.start_date || "Start"} – {proj.end_date || "Present"}
                    </p>
                  )}
                  {proj.description && <p className="profile-item-desc">{proj.description}</p>}
                  {techList.length > 0 && (
                    <div className="profile-chip-list" style={{ marginTop: "0.45rem" }}>
                      {techList.map((tech) => (
                        <span key={tech} className="profile-mini-tag">
                          {tech}
                        </span>
                      ))}
                    </div>
                  )}
                  {(ghHref || demoHref) && (
                    <div className="profile-item-links">
                      {ghHref && (
                        <a href={ghHref} target="_blank" rel="noopener noreferrer" className="profile-open-link">
                          GitHub Repo <span aria-hidden="true">↗</span>
                        </a>
                      )}
                      {demoHref && (
                        <a href={demoHref} target="_blank" rel="noopener noreferrer" className="profile-open-link">
                          Live Demo <span aria-hidden="true">↗</span>
                        </a>
                      )}
                    </div>
                  )}
                </div>
                <div className="profile-item-actions">
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    aria-label={`Edit ${proj.project_name}`}
                    onClick={() => openEdit(proj)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn-danger btn-sm"
                    aria-label={`Delete ${proj.project_name}`}
                    onClick={() => setConfirmDelete(proj)}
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
        title="Delete project?"
        message={`Remove "${confirmDelete?.project_name || ""}" from your portfolio?`}
        confirmLabel="Delete"
        danger
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </section>
  );
}
