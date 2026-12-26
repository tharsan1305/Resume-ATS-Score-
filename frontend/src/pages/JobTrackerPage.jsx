import { useCallback, useEffect, useMemo, useState } from "react";
import AppShell from "../components/AppShell.jsx";
import ConfirmModal from "../components/ConfirmModal.jsx";
import { IconClock, IconPlus, IconSearch } from "../components/Icons.jsx";
import JobCalendarView from "../components/jobs/JobCalendarView.jsx";
import JobDetailsModal from "../components/jobs/JobDetailsModal.jsx";
import JobFormModal from "../components/jobs/JobFormModal.jsx";
import ImportApplicationModal from "../components/jobs/ImportApplicationModal.jsx";
import ApplicationConfirmModal from "../components/jobs/ApplicationConfirmModal.jsx";
import {
  APPLICATION_STATUSES,
  EMPLOYMENT_TYPES,
  STATUS_META,
  WORK_MODES,
  formatDateTime,
  formatShortDate,
  getDeadlineState,
} from "../components/jobs/jobUtils.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import "../job-tracker.css";
import { apiRequest, friendlyError } from "../lib/api.js";

const PAGE_SIZE = 10;

const DEFAULT_FILTERS = {
  search: "",
  status: "All",
  employment_type: "",
  work_mode: "",
  location: "",
  sort: "newest",
};

const EMPTY_ANALYTICS = {
  total: 0,
  saved: 0,
  applied: 0,
  assessments: 0,
  under_review: 0,
  interview: 0,
  offers: 0,
  selected: 0,
  rejected: 0,
  withdrawn: 0,
  active_count: 0,
  interview_rate: 0,
  selection_rate: 0,
  response_rate: 0,
  upcoming_deadlines_count: 0,
  overdue_count: 0,
  pending_reminders_count: 0,
};

export default function JobTrackerPage() {
  const { token } = useAuth();
  const { showToast } = useToast();

  const [apps, setApps] = useState([]);
  const [analytics, setAnalytics] = useState(EMPTY_ANALYTICS);
  const [allReminders, setAllReminders] = useState([]);
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [viewMode, setViewMode] = useState("table"); // table | card | calendar
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);

  // Modals
  const [formOpen, setFormOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [editingApp, setEditingApp] = useState(null);
  const [detailAppId, setDetailAppId] = useState(null);
  const [detailTab, setDetailTab] = useState("overview");
  const [detailRefreshKey, setDetailRefreshKey] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadAnalyticsAndReminders = useCallback(async () => {
    const [anRes, remRes] = await Promise.all([
      apiRequest("/api/applications/analytics", { token }),
      apiRequest("/api/applications/reminders", { token }),
    ]);
    if (anRes.ok && anRes.data) setAnalytics({ ...EMPTY_ANALYTICS, ...anRes.data });
    if (remRes.ok && Array.isArray(remRes.data)) setAllReminders(remRes.data);
  }, [token]);

  const loadApps = useCallback(async () => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    if (filters.search.trim()) params.set("search", filters.search.trim());
    if (filters.status && filters.status !== "All") params.set("status", filters.status);
    if (filters.employment_type) params.set("employment_type", filters.employment_type);
    if (filters.work_mode) params.set("work_mode", filters.work_mode);
    if (filters.location.trim()) params.set("location", filters.location.trim());
    if (filters.sort) params.set("sort", filters.sort);

    const qs = params.toString();
    const res = await apiRequest(`/api/applications${qs ? `?${qs}` : ""}`, { token });
    if (res.ok && Array.isArray(res.data)) {
      setApps(res.data);
      setPage(1);
    } else {
      setError(friendlyError(res.data?.error, "Could not load job applications."));
    }
    setLoading(false);
  }, [token, filters]);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadApps(), loadAnalyticsAndReminders()]);
  }, [loadApps, loadAnalyticsAndReminders]);

  useEffect(() => {
    loadApps();
  }, [loadApps]);

  useEffect(() => {
    loadAnalyticsAndReminders();
  }, [loadAnalyticsAndReminders]);

  const handleSaveApp = async (payload, id) => {
    const path = id ? `/api/applications/${encodeURIComponent(id)}` : "/api/applications";
    const res = await apiRequest(path, {
      method: id ? "PUT" : "POST",
      token,
      body: payload,
    });
    if (!res.ok) {
      return { ok: false, error: friendlyError(res.data?.error, "Could not save job application.") };
    }
    showToast(id ? "Application updated!" : "Application added!", "success");
    setFormOpen(false);
    setEditingApp(null);
    if (id && id === detailAppId) {
      setDetailRefreshKey((k) => k + 1);
    }
    await refreshAll();
    return { ok: true };
  };

  const handleQuickStatus = async (app, newStatus) => {
    if (newStatus === app.status) return;
    const res = await apiRequest(`/api/applications/${encodeURIComponent(app.id)}/status`, {
      method: "PATCH",
      token,
      body: { status: newStatus },
    });
    if (!res.ok) {
      showToast(friendlyError(res.data?.error, "Could not update status."), "error");
      return;
    }
    setApps((prev) => prev.map((a) => (a.id === app.id ? res.data : a)));
    showToast(`Moved ${app.company} to ${newStatus}.`, "success");
    loadAnalyticsAndReminders();
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const res = await apiRequest(`/api/applications/${encodeURIComponent(deleteTarget.id)}`, {
        method: "DELETE",
        token,
      });
      if (!res.ok) {
        showToast(friendlyError(res.data?.error, "Could not delete application."), "error");
        return;
      }
      showToast("Application deleted.", "success");
      if (detailAppId === deleteTarget.id) setDetailAppId(null);
      setDeleteTarget(null);
      await refreshAll();
    } finally {
      setDeleting(false);
    }
  };

  const handleExportCsv = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const params = new URLSearchParams();
      if (filters.search.trim()) params.set("search", filters.search.trim());
      if (filters.status && filters.status !== "All") params.set("status", filters.status);
      const qs = params.toString();
      const response = await fetch(`/api/applications/export${qs ? `?${qs}` : ""}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!response.ok) {
        showToast("Could not export CSV.", "error");
        return;
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "job-applications.csv";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast("Exported job-applications.csv!", "success");
    } catch {
      showToast("Could not export CSV.", "error");
    } finally {
      setExporting(false);
    }
  };

  const openDetails = (appId, tab = "overview") => {
    setDetailTab(tab);
    setDetailAppId(appId);
  };

  const pendingReminders = useMemo(
    () => allReminders.filter((r) => !r.is_completed).slice(0, 4),
    [allReminders]
  );

  const totalPages = Math.max(1, Math.ceil(apps.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedApps = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return apps.slice(start, start + PAGE_SIZE);
  }, [apps, safePage]);

  const statusTileData = [
    { label: "Total Applications", filterStatus: "All", count: analytics.total },
    { label: "Applied", filterStatus: "Applied", count: analytics.applied },
    { label: "Assessments", filterStatus: "Assessment Pending", count: analytics.assessments || 0 },
    { label: "Interviews", filterStatus: "Interview", count: analytics.interview },
    { label: "Offers", filterStatus: "Offer", count: analytics.offers ?? analytics.selected ?? 0 },
    { label: "Rejected", filterStatus: "Rejected", count: analytics.rejected },
  ];

  const hasActiveFilters =
    filters.search.trim() !== "" ||
    filters.status !== "All" ||
    filters.employment_type !== "" ||
    filters.work_mode !== "" ||
    filters.location.trim() !== "" ||
    filters.sort !== "newest";

  return (
    <AppShell>
      <div className="jt-page">
        {/* Header */}
        <header className="jt-header">
          <div>
            <h1>Job Application Tracker</h1>
            <p className="subtitle">
              Manage applications, deadlines, reminders, notes, ATS resume matches, and AI interview prep in one workspace.
            </p>
          </div>
          <div className="jt-header-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={refreshAll}
              disabled={loading}
            >
              Refresh
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleExportCsv}
              disabled={exporting}
            >
              {exporting ? "Exporting..." : "Export CSV"}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => window.print()}
            >
              Print Report
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setImportOpen(true)}
            >
              Import Application
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setEditingApp(null);
                setFormOpen(true);
              }}
            >
              <IconPlus size={15} /> Add Application
            </button>
          </div>
        </header>

        {/* 6 KPI Cards */}
        <section className="jt-status-grid" aria-label="Application status counts">
          {statusTileData.map((tile) => {
            const active =
              tile.filterStatus !== "All" && filters.status === tile.filterStatus;
            return (
              <button
                key={tile.label}
                type="button"
                className={`jt-stat-tile${active ? " is-active" : ""}`}
                onClick={() =>
                  setFilters((prev) => ({
                    ...prev,
                    status:
                      tile.filterStatus === "All"
                        ? "All"
                        : prev.status === tile.filterStatus
                          ? "All"
                          : tile.filterStatus,
                  }))
                }
              >
                <span className="jt-stat-label">{tile.label}</span>
                <span className="jt-stat-value">{tile.count}</span>
              </button>
            );
          })}
        </section>

        {/* 4 Real Conversion-Rate Metric Cards */}
        <section className="jt-metrics-grid" aria-label="Pipeline metrics">
          <div className="jt-metric-card">
            <div className="jt-metric-top">
              <span className="jt-stat-label">Active Pipeline</span>
              <span className="jt-metric-num">{analytics.active_count}</span>
            </div>
            <span className="jt-metric-sub">
              {analytics.total} total • {analytics.upcoming_deadlines_count} due in 7d • {analytics.overdue_count} overdue
            </span>
          </div>

          <div className="jt-metric-card">
            <div className="jt-metric-top">
              <span className="jt-stat-label">Response Rate</span>
              <span className="jt-metric-num">{analytics.response_rate}%</span>
            </div>
            <div className="jt-progress-track">
              <div className="jt-progress-fill" style={{ width: `${Math.min(100, analytics.response_rate)}%` }} />
            </div>
            <span className="jt-metric-sub">Interviews + outcomes / submitted</span>
          </div>

          <div className="jt-metric-card">
            <div className="jt-metric-top">
              <span className="jt-stat-label">Interview Rate</span>
              <span className="jt-metric-num">{analytics.interview_rate}%</span>
            </div>
            <div className="jt-progress-track">
              <div className="jt-progress-fill amber" style={{ width: `${Math.min(100, analytics.interview_rate)}%` }} />
            </div>
            <span className="jt-metric-sub">Interview or selected / submitted</span>
          </div>

          <div className="jt-metric-card">
            <div className="jt-metric-top">
              <span className="jt-stat-label">Selection Rate</span>
              <span className="jt-metric-num">{analytics.selection_rate}%</span>
            </div>
            <div className="jt-progress-track">
              <div className="jt-progress-fill teal" style={{ width: `${Math.min(100, analytics.selection_rate)}%` }} />
            </div>
            <span className="jt-metric-sub">
              Selected / submitted • {analytics.pending_reminders_count} pending reminders
            </span>
          </div>
        </section>

        {/* Upcoming Reminders Banner */}
        {pendingReminders.length > 0 && (
          <section className="jt-reminders-banner" aria-label="Upcoming reminders">
            <div className="jt-reminders-banner-head">
              <div className="jt-reminders-banner-title">
                <IconClock size={16} />
                Upcoming Reminders ({analytics.pending_reminders_count} pending)
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setViewMode("calendar")}
              >
                Open Calendar
              </button>
            </div>
            <div className="jt-reminders-strip">
              {pendingReminders.map((rem) => (
                <button
                  key={rem.id}
                  type="button"
                  className="jt-reminder-chip"
                  onClick={() => openDetails(rem.application_id, "reminders")}
                >
                  <div>
                    <strong>{rem.title}</strong>
                    <span>{rem.company} — {rem.role}</span>
                    <span>{formatDateTime(rem.reminder_at)}</span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Filter Toolbar & Main View */}
        <section className="card" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          <div className="jt-toolbar">
            <div className="jt-toolbar-row">
              <div className="field">
                <label htmlFor="jt-search">Search</label>
                <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                  <input
                    id="jt-search"
                    value={filters.search}
                    onChange={(e) => setFilters((prev) => ({ ...prev, search: e.target.value }))}
                    placeholder="Company, role, location, or skill..."
                    style={{ width: "100%" }}
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="jt-filter-status">Status</label>
                <select
                  id="jt-filter-status"
                  value={filters.status}
                  onChange={(e) => setFilters((prev) => ({ ...prev, status: e.target.value }))}
                >
                  <option value="All">All Statuses</option>
                  {APPLICATION_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="jt-filter-emp">Type</label>
                <select
                  id="jt-filter-emp"
                  value={filters.employment_type}
                  onChange={(e) => setFilters((prev) => ({ ...prev, employment_type: e.target.value }))}
                >
                  <option value="">All Types</option>
                  {EMPLOYMENT_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="jt-filter-mode">Work Mode</label>
                <select
                  id="jt-filter-mode"
                  value={filters.work_mode}
                  onChange={(e) => setFilters((prev) => ({ ...prev, work_mode: e.target.value }))}
                >
                  <option value="">All Modes</option>
                  {WORK_MODES.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="jt-filter-sort">Sort By</label>
                <select
                  id="jt-filter-sort"
                  value={filters.sort}
                  onChange={(e) => setFilters((prev) => ({ ...prev, sort: e.target.value }))}
                >
                  <option value="newest">Newest Updated</option>
                  <option value="oldest">Oldest Added</option>
                  <option value="deadline">Upcoming Deadline</option>
                  <option value="company">Company (A–Z)</option>
                </select>
              </div>

              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={!hasActiveFilters}
                onClick={() => setFilters(DEFAULT_FILTERS)}
                style={{ height: "40px" }}
              >
                Reset Filters
              </button>
            </div>

            <div className="jt-toolbar-bottom">
              <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
                <span className="subtitle" style={{ fontSize: "0.86rem" }}>
                  <IconSearch size={14} /> Showing <strong>{apps.length}</strong>{" "}
                  {apps.length === 1 ? "application" : "applications"}
                </span>
                <input
                  aria-label="Filter by location"
                  value={filters.location}
                  onChange={(e) => setFilters((prev) => ({ ...prev, location: e.target.value }))}
                  placeholder="Filter location..."
                  style={{ maxWidth: "180px", padding: "0.32rem 0.6rem", fontSize: "0.83rem" }}
                />
              </div>

              <div className="jt-view-switch" role="group" aria-label="View mode">
                <button
                  type="button"
                  className={`jt-view-btn${viewMode === "table" ? " is-active" : ""}`}
                  onClick={() => setViewMode("table")}
                >
                  Table
                </button>
                <button
                  type="button"
                  className={`jt-view-btn${viewMode === "card" ? " is-active" : ""}`}
                  onClick={() => setViewMode("card")}
                >
                  Cards
                </button>
                <button
                  type="button"
                  className={`jt-view-btn${viewMode === "calendar" ? " is-active" : ""}`}
                  onClick={() => setViewMode("calendar")}
                >
                  Calendar
                </button>
              </div>
            </div>
          </div>

          {error && <div className="alert alert-error">{error}</div>}

          {loading ? (
            <div className="skeleton skeleton-box" />
          ) : viewMode === "calendar" ? (
            <JobCalendarView
              apps={apps}
              reminders={allReminders}
              onOpenApp={(id) => openDetails(id, "overview")}
            />
          ) : apps.length === 0 ? (
            <div className="empty-state" style={{ textAlign: "center", padding: "2rem 1rem" }}>
              <p className="subtitle" style={{ marginBottom: "0.85rem" }}>
                {hasActiveFilters
                  ? "No applications match your current filters."
                  : "You haven't added any job applications yet."}
              </p>
              {hasActiveFilters ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setFilters(DEFAULT_FILTERS)}
                >
                  Reset Filters
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    setEditingApp(null);
                    setFormOpen(true);
                  }}
                >
                  <IconPlus size={15} /> Add Your First Application
                </button>
              )}
            </div>
          ) : viewMode === "table" ? (
            <div className="jt-table-wrap">
              <table className="jt-table">
                <thead>
                  <tr>
                    <th>Company</th>
                    <th>Role</th>
                    <th>Location</th>
                    <th>Applied Date</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedApps.map((app) => {
                    const due = getDeadlineState(app.deadline, app.status);
                    return (
                      <tr key={app.id}>
                        <td className="jt-company-cell">
                          <button
                            type="button"
                            onClick={() => openDetails(app.id, "overview")}
                            style={{
                              background: "none",
                              border: 0,
                              padding: 0,
                              textAlign: "left",
                              cursor: "pointer",
                              color: "inherit",
                            }}
                          >
                            <strong>{app.company}</strong>
                            {app.source_platform && app.source_platform !== "Manual" && (
                              <span>{app.source_platform}</span>
                            )}
                          </button>
                        </td>
                        <td>
                          <button
                            type="button"
                            onClick={() => openDetails(app.id, "overview")}
                            style={{
                              background: "none",
                              border: 0,
                              padding: 0,
                              textAlign: "left",
                              cursor: "pointer",
                              color: "inherit",
                            }}
                          >
                            <span>{app.role}</span>
                          </button>
                        </td>
                        <td>
                          <div className="jt-meta-pills">
                            {app.location ? (
                              <span className="jt-meta-pill">{app.location}</span>
                            ) : (
                              <span className="hint">—</span>
                            )}
                          </div>
                        </td>
                        <td>
                          <div style={{ display: "flex", flexDirection: "column", gap: "0.2rem", alignItems: "flex-start" }}>
                            <span>{formatShortDate(app.applied_date || app.deadline)}</span>
                            {due && <span className={`jt-due-tag ${due.kind}`}>{due.label}</span>}
                          </div>
                        </td>
                        <td>
                          <select
                            aria-label={`Change status for ${app.company}`}
                            value={app.status}
                            onChange={(e) => handleQuickStatus(app, e.target.value)}
                            style={{ fontSize: "0.82rem", padding: "0.3rem 0.5rem" }}
                          >
                            {APPLICATION_STATUSES.map((s) => (
                              <option key={s} value={s}>{s}</option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <div className="jt-row-actions">
                            {app.status === "Saved" && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => setConfirmTarget(app)}
                              >
                                Confirm
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => openDetails(app.id, "overview")}
                            >
                              View
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                setEditingApp(app);
                                setFormOpen(true);
                              }}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn-danger-outline btn-sm"
                              onClick={() => setDeleteTarget(app)}
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="jt-cards-grid">
              {pagedApps.map((app) => {
                const due = getDeadlineState(app.deadline, app.status);
                const badgeClass = STATUS_META[app.status]?.badgeClass || "jt-badge-saved";
                return (
                  <article key={app.id} className="jt-job-card">
                    <div className="jt-job-card-head">
                      <div>
                        <h3>{app.company}</h3>
                        <div className="jt-job-card-role">{app.role}</div>
                      </div>
                      <span className={`jt-badge ${badgeClass}`}>{app.status}</span>
                    </div>

                    <div className="jt-meta-pills">
                      {app.location && <span className="jt-meta-pill">{app.location}</span>}
                      {app.employment_type && <span className="jt-meta-pill">{app.employment_type}</span>}
                      {app.work_mode && <span className="jt-meta-pill">{app.work_mode}</span>}
                      {app.salary_range && <span className="jt-meta-pill">{app.salary_range}</span>}
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "0.45rem", flexWrap: "wrap", fontSize: "0.82rem", color: "var(--subtle)" }}>
                      <span>Deadline: {formatShortDate(app.deadline)}</span>
                      {due && <span className={`jt-due-tag ${due.kind}`}>{due.label}</span>}
                    </div>

                    <div className="jt-job-card-footer">
                      <select
                        aria-label={`Change status for ${app.company}`}
                        value={app.status}
                        onChange={(e) => handleQuickStatus(app, e.target.value)}
                        style={{ fontSize: "0.8rem", padding: "0.28rem 0.45rem" }}
                      >
                        {APPLICATION_STATUSES.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                      <div className="actions-inline">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => openDetails(app.id, "overview")}
                        >
                          Details
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            setEditingApp(app);
                            setFormOpen(true);
                          }}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn-danger-outline btn-sm"
                          onClick={() => setDeleteTarget(app)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {viewMode !== "calendar" && apps.length > PAGE_SIZE && (
            <div className="jt-pagination">
              <span>
                Page {safePage} of {totalPages} ({apps.length} total)
              </span>
              <div className="jt-pagination-btns">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  &larr; Prev
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next &rarr;
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      <JobFormModal
        open={formOpen}
        initialApp={editingApp}
        onSave={handleSaveApp}
        onClose={() => {
          setFormOpen(false);
          setEditingApp(null);
        }}
      />

      <JobDetailsModal
        open={Boolean(detailAppId)}
        appId={detailAppId}
        initialTab={detailTab}
        refreshKey={detailRefreshKey}
        onClose={() => setDetailAppId(null)}
        onEdit={(appToEdit) => {
          setEditingApp(appToEdit);
          setFormOpen(true);
        }}
        onConfirm={(appToConfirm) => setConfirmTarget(appToConfirm)}
        onDelete={(appToDelete) => setDeleteTarget(appToDelete)}
        onAppChanged={refreshAll}
      />

      <ImportApplicationModal
        open={importOpen}
        token={token}
        onClose={() => setImportOpen(false)}
        onImported={() => {
          refreshAll();
        }}
        onOpenExisting={(existingId) => openDetails(existingId, "overview")}
      />

      <ApplicationConfirmModal
        open={Boolean(confirmTarget)}
        application={confirmTarget}
        token={token}
        onClose={() => setConfirmTarget(null)}
        onConfirmed={() => {
          setDetailRefreshKey((k) => k + 1);
          refreshAll();
        }}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete job application?"
        message={`Remove "${deleteTarget?.company} — ${deleteTarget?.role}" along with its history, notes, reminders, and linked match records?`}
        confirmLabel="Delete"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </AppShell>
  );
}
