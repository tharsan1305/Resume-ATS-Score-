import { useEffect, useState } from "react";
import { EMPLOYMENT_TYPES } from "./profileUtils.js";

export default function CareerPreferencesForm({ profile, saving, onSave }) {
  const [targetJobRole, setTargetJobRole] = useState(profile?.target_job_role || "");
  const [preferredIndustry, setPreferredIndustry] = useState(profile?.preferred_industry || "");
  const [preferredLocation, setPreferredLocation] = useState(profile?.preferred_location || "");
  const [employmentType, setEmploymentType] = useState(profile?.employment_type || "");
  const [internshipPreference, setInternshipPreference] = useState(profile?.internship_preference || "");
  const [preferredTechStack, setPreferredTechStack] = useState(profile?.preferred_tech_stack || "");
  const [careerObjective, setCareerObjective] = useState(profile?.career_objective || "");
  const [error, setError] = useState("");

  useEffect(() => {
    setTargetJobRole(profile?.target_job_role || "");
    setPreferredIndustry(profile?.preferred_industry || "");
    setPreferredLocation(profile?.preferred_location || "");
    setEmploymentType(profile?.employment_type || "");
    setInternshipPreference(profile?.internship_preference || "");
    setPreferredTechStack(profile?.preferred_tech_stack || "");
    setCareerObjective(profile?.career_objective || "");
    setError("");
  }, [profile]);

  const handleCancel = () => {
    setTargetJobRole(profile?.target_job_role || "");
    setPreferredIndustry(profile?.preferred_industry || "");
    setPreferredLocation(profile?.preferred_location || "");
    setEmploymentType(profile?.employment_type || "");
    setInternshipPreference(profile?.internship_preference || "");
    setPreferredTechStack(profile?.preferred_tech_stack || "");
    setCareerObjective(profile?.career_objective || "");
    setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const res = await onSave({
      target_job_role: targetJobRole.trim(),
      preferred_industry: preferredIndustry.trim(),
      preferred_location: preferredLocation.trim(),
      employment_type: employmentType.trim(),
      internship_preference: internshipPreference.trim(),
      preferred_tech_stack: preferredTechStack.trim(),
      career_objective: careerObjective.trim(),
    });
    if (res?.error) setError(res.error);
  };

  return (
    <section className="card">
      <div className="profile-card-head">
        <h2>Career Preferences</h2>
        <p className="subtitle">Tell us what roles, industries, and technologies you are targeting.</p>
      </div>

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginTop: "0.75rem" }}>
          {error}
        </div>
      )}

      <form className="stacked-form" onSubmit={handleSubmit}>
        <div className="input-grid">
          <div className="field">
            <label htmlFor="career-role">Target Job Role</label>
            <input
              id="career-role"
              type="text"
              maxLength={120}
              placeholder="e.g., Full-Stack Developer, Cloud Engineer"
              value={targetJobRole}
              onChange={(e) => setTargetJobRole(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="career-industry">Preferred Industry</label>
            <input
              id="career-industry"
              type="text"
              maxLength={120}
              placeholder="e.g., SaaS, FinTech, AI, Cloud"
              value={preferredIndustry}
              onChange={(e) => setPreferredIndustry(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="career-location">Preferred Job Location</label>
            <input
              id="career-location"
              type="text"
              maxLength={120}
              placeholder="e.g., Bengaluru, Chennai, Remote, Hybrid"
              value={preferredLocation}
              onChange={(e) => setPreferredLocation(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="career-type">Employment Type</label>
            <select
              id="career-type"
              value={employmentType}
              onChange={(e) => setEmploymentType(e.target.value)}
            >
              <option value="">Select employment type</option>
              {EMPLOYMENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="career-internship">Internship Preference</label>
            <input
              id="career-internship"
              type="text"
              maxLength={120}
              placeholder="e.g., Summer 2026, 6-month remote internship"
              value={internshipPreference}
              onChange={(e) => setInternshipPreference(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="career-stack">Preferred Tech Stack</label>
            <input
              id="career-stack"
              type="text"
              maxLength={500}
              placeholder="e.g., React, Node.js, Rust, PostgreSQL, AWS"
              value={preferredTechStack}
              onChange={(e) => setPreferredTechStack(e.target.value)}
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="career-objective">Career Objective</label>
          <textarea
            id="career-objective"
            rows={4}
            maxLength={1500}
            placeholder="Write a concise 2-3 sentence summary of your career goals and what kind of team/problems excite you."
            value={careerObjective}
            onChange={(e) => setCareerObjective(e.target.value)}
          />
          <span className="hint">{careerObjective.length}/1500 characters</span>
        </div>

        <div className="actions">
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? "Saving..." : "Save Career Preferences"}
          </button>
          <button type="button" className="btn-secondary" disabled={saving} onClick={handleCancel}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}
