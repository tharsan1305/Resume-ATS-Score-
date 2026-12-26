import { getInitials, getSafeHref } from "./profileUtils.js";

const QUICK_LINKS = [
  { key: "linkedin_url", label: "LinkedIn" },
  { key: "github_url", label: "GitHub" },
  { key: "aws_builder_profile_url", label: "AWS Builder" },
  { key: "leetcode_url", label: "LeetCode" },
  { key: "hackerrank_url", label: "HackerRank" },
  { key: "codechef_url", label: "CodeChef" },
  { key: "geeksforgeeks_url", label: "GFG" },
  { key: "portfolio_url", label: "Portfolio" },
  { key: "personal_website_url", label: "Website" },
];

export default function ProfileHeader({ profile, socialLinks, email, hasRecord, loading }) {
  const fullName = profile?.full_name || "Student Profile";
  const initials = getInitials(profile?.full_name, email);

  const subtitleParts = [
    profile?.target_job_role,
    profile?.college_name || (profile?.dept ? `${profile.dept}${profile?.year ? ` · ${profile.year}` : ""}` : ""),
    profile?.location,
  ].filter(Boolean);

  const savedLinks = QUICK_LINKS.map((item) => ({
    ...item,
    href: getSafeHref(socialLinks?.[item.key]),
  })).filter((item) => Boolean(item.href));

  return (
    <section className="card profile-hero-card">
      <div className="profile-hero-top">
        <div className="profile-hero-identity">
          <div className="profile-hero-avatar" aria-hidden="true">
            {initials}
          </div>
          <div className="profile-hero-meta">
            <div className="profile-hero-name-row">
              <h1>{fullName}</h1>
              <span className={`status-badge ${loading ? "status-checking" : hasRecord ? "status-ok" : "status-checking"}`}>
                {loading ? "Loading..." : hasRecord ? "Saved in DB" : "Complete Setup"}
              </span>
            </div>
            {subtitleParts.length > 0 ? (
              <p className="subtitle">{subtitleParts.join(" · ")}</p>
            ) : (
              <p className="subtitle">Add your academic details, target role, and portfolio links below.</p>
            )}
            <p className="hint profile-hero-email">{email || "No email loaded"}</p>
          </div>
        </div>
      </div>

      {savedLinks.length > 0 && (
        <div className="profile-hero-links" aria-label="Saved public profiles">
          {savedLinks.map((link) => (
            <a
              key={link.key}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className="profile-social-badge"
            >
              <span>{link.label}</span>
              <span aria-hidden="true">↗</span>
            </a>
          ))}
        </div>
      )}
    </section>
  );
}
