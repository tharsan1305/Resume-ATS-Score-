export default function ProfileCompletionCard({ completion, loading, onSelectTab }) {
  if (loading) {
    return (
      <section className="card">
        <div className="empty-state" role="status" aria-live="polite">
          <div className="spinner" aria-hidden="true" />
          <p className="subtitle">Calculating profile completion...</p>
        </div>
      </section>
    );
  }

  const overall = completion?.overall_percent ?? 0;
  const sections = completion?.sections || [];
  const missing = completion?.missing_recommended || [];

  return (
    <section className="card profile-completion-card">
      <div className="profile-completion-head">
        <div>
          <h2>Profile Completion</h2>
          <p className="subtitle">
            Complete key sections so your career portfolio and future AI resume tools have accurate context.
          </p>
        </div>
        <div className="profile-completion-score" aria-label={`Profile completion ${overall} percent`}>
          {overall}%
        </div>
      </div>

      <div className="bar-track profile-progress-track" role="progressbar" aria-valuenow={overall} aria-valuemin={0} aria-valuemax={100}>
        <div
          className="bar-fill profile-progress-fill"
          style={{ width: `${Math.min(100, Math.max(0, overall))}%` }}
        />
      </div>

      <div className="profile-sections-grid">
        {sections.map((section) => (
          <button
            key={section.key}
            type="button"
            className={`profile-section-tile ${section.completed ? "is-complete" : ""}`}
            onClick={() => onSelectTab?.(section.tab)}
          >
            <div className="profile-section-tile-top">
              <span className="profile-section-title">{section.label}</span>
              <span className={`profile-section-pct ${section.completed ? "pct-done" : ""}`}>
                {section.percent}%
              </span>
            </div>
            <p className="hint profile-section-hint">{section.hint}</p>
            <span className="profile-section-cta">
              {section.completed ? "Review" : "Update"} <span aria-hidden="true">→</span>
            </span>
          </button>
        ))}
      </div>

      {missing.length > 0 && (
        <div className="profile-missing-box">
          <h3>Recommended next steps</h3>
          <ul>
            {missing.slice(0, 4).map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
