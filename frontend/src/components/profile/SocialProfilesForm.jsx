import { useEffect, useState } from "react";
import { getSafeHref, validateOptionalUrl } from "./profileUtils.js";

const LINK_FIELDS = [
  { key: "linkedin_url", label: "LinkedIn Profile URL", placeholder: "https://linkedin.com/in/your-handle" },
  { key: "github_url", label: "GitHub Profile URL", placeholder: "https://github.com/your-username" },
  {
    key: "aws_builder_id",
    label: "AWS Builder ID",
    placeholder: "e.g., your-builder-alias or public ID",
    isText: true,
    helper: "Your public AWS Builder alias/handle only — never enter your password, access keys, or tokens.",
  },
  {
    key: "aws_builder_profile_url",
    label: "AWS Builder Profile URL",
    placeholder: "https://profile.aws.amazon.com/...",
  },
  { key: "leetcode_url", label: "LeetCode Profile URL", placeholder: "https://leetcode.com/u/your-username" },
  { key: "hackerrank_url", label: "HackerRank Profile URL", placeholder: "https://www.hackerrank.com/profile/your-username" },
  { key: "codechef_url", label: "CodeChef Profile URL", placeholder: "https://www.codechef.com/users/your-username" },
  { key: "geeksforgeeks_url", label: "GeeksforGeeks Profile URL", placeholder: "https://www.geeksforgeeks.org/user/your-username" },
  { key: "portfolio_url", label: "Portfolio URL", placeholder: "https://your-portfolio.dev" },
  { key: "personal_website_url", label: "Personal Website URL", placeholder: "https://your-website.com" },
];

function emptyLinks() {
  const obj = {};
  for (const f of LINK_FIELDS) obj[f.key] = "";
  return obj;
}

export default function SocialProfilesForm({ socialLinks, saving, onSave }) {
  const [form, setForm] = useState(() => ({ ...emptyLinks(), ...(socialLinks || {}) }));
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");

  useEffect(() => {
    setForm({ ...emptyLinks(), ...(socialLinks || {}) });
    setFieldErrors({});
    setError("");
  }, [socialLinks]);

  const handleChange = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleCancel = () => {
    setForm({ ...emptyLinks(), ...(socialLinks || {}) });
    setFieldErrors({});
    setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    const nextErrors = {};
    const payload = {};

    for (const field of LINK_FIELDS) {
      const val = (form[field.key] || "").trim();
      if (field.isText) {
        if (val.length > 120) {
          nextErrors[field.key] = "AWS Builder ID must be 120 characters or fewer.";
        }
        payload[field.key] = val;
      } else {
        const check = validateOptionalUrl(val);
        if (!check.valid) {
          nextErrors[field.key] = check.error;
        }
        payload[field.key] = check.url || "";
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setError("Please fix the highlighted URL fields before saving.");
      return;
    }

    const res = await onSave(payload);
    if (res?.error) setError(res.error);
  };

  return (
    <section className="card">
      <div className="profile-card-head">
        <h2>Social &amp; Developer Profiles</h2>
        <p className="subtitle">
          All fields are optional. Add public profile links to showcase your coding and portfolio work.
        </p>
      </div>

      <div className="alert alert-info profile-security-note" role="note">
        <strong>Security reminder:</strong> Only share <em>public</em> profile URLs and handles. Never enter passwords, AWS access keys, secret keys, or API tokens anywhere in your profile.
      </div>

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginTop: "0.75rem" }}>
          {error}
        </div>
      )}

      <form className="stacked-form" onSubmit={handleSubmit}>
        <div className="input-grid">
          {LINK_FIELDS.map((field) => {
            const safeHref = !field.isText ? getSafeHref(form[field.key]) : null;
            return (
              <div className="field" key={field.key}>
                <div className="profile-field-label-row">
                  <label htmlFor={`social-${field.key}`}>{field.label}</label>
                  {safeHref && (
                    <a
                      href={safeHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="profile-open-link"
                    >
                      Open Profile <span aria-hidden="true">↗</span>
                    </a>
                  )}
                </div>
                <input
                  id={`social-${field.key}`}
                  type={field.isText ? "text" : "url"}
                  maxLength={field.isText ? 120 : 300}
                  placeholder={field.placeholder}
                  value={form[field.key] || ""}
                  onChange={(e) => handleChange(field.key, e.target.value)}
                  aria-invalid={Boolean(fieldErrors[field.key])}
                />
                {field.helper && <span className="hint">{field.helper}</span>}
                {fieldErrors[field.key] && (
                  <span className="profile-field-error" role="alert">
                    {fieldErrors[field.key]}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <div className="actions">
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? "Saving..." : "Save Social Profiles"}
          </button>
          <button type="button" className="btn-secondary" disabled={saving} onClick={handleCancel}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}
