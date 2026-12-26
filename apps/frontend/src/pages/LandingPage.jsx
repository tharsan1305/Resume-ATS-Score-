import { useState } from "react";
import { Link } from "react-router-dom";
import {
  IconChart,
  IconClose,
  IconEdit,
  IconLogo,
  IconMenu,
  IconSearch,
  IconSpark,
  IconTarget,
} from "../components/Icons.jsx";

const TEAM_MEMBERS = [
  {
    initials: "M1",
    name: "[Name 1]",
    role: "[Role]",
    department: "[Department]",
    avatarClass: "",
  },
  {
    initials: "M2",
    name: "[Name 2]",
    role: "[Role]",
    department: "[Department]",
    avatarClass: "teal",
  },
  {
    initials: "M3",
    name: "[Name 3]",
    role: "[Role]",
    department: "[Department]",
    avatarClass: "amber",
  },
];

const STEPS = [
  { num: 1, title: "Sign up", text: "Create your student account in seconds." },
  { num: 2, title: "Add resume", text: "Paste your resume text (PDF/DOCX upload coming soon)." },
  { num: 3, title: "Paste job description", text: "Add the internship or job role you want to target." },
  { num: 4, title: "See score and fixes", text: "Review your estimated ATS score, keywords, and missing sections." },
];

const FEATURES = [
  {
    title: "Estimated ATS Score",
    text: "Weighted score out of 100 across keywords (50), experience & projects (25), sections (15), and wording (10).",
    icon: <IconTarget />,
    iconClass: "icon-indigo",
    badge: null,
  },
  {
    title: "Missing Keywords",
    text: "Spot matched skills in green, missing job keywords in red, and missing resume sections in amber.",
    icon: <IconSearch />,
    iconClass: "icon-teal",
    badge: null,
  },
  {
    title: "Dashboard History",
    text: "Save checks in your private student account, track latest and best scores, and delete your records anytime.",
    icon: <IconChart />,
    iconClass: "icon-indigo",
    badge: null,
  },
  {
    title: "Resume Corrections",
    text: "Grounded Before and After bullet suggestions that never invent skills, jobs, or achievements.",
    icon: <IconEdit />,
    iconClass: "icon-amber",
    badge: "Coming soon",
  },
  {
    title: "AI Prompts",
    text: "Dedicated prompt buttons to improve your summary, rewrite project points, fix grammar, and tailor to the job.",
    icon: <IconSpark />,
    iconClass: "icon-teal",
    badge: "Coming soon",
  },
];

export default function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);

  const closeMenu = () => setMenuOpen(false);

  return (
    <div id="home">
      {/* Navbar */}
      <header className="landing-nav">
        <div className="landing-nav-inner">
          <a href="#home" className="brand-link" onClick={closeMenu}>
            <span className="brand-icon">
              <IconLogo size={20} />
            </span>
            <span>ATS Resume Checker</span>
          </a>

          <nav className="landing-links" aria-label="Primary navigation">
            <a href="#home">Home</a>
            <a href="#features">Features</a>
            <a href="#how-it-works">How It Works</a>
            <a href="#team">Team</a>
          </nav>

          <div className="landing-nav-cta">
            <Link to="/login" className="btn btn-secondary btn-sm">
              Log In
            </Link>
            <Link to="/signup" className="btn btn-primary btn-sm">
              Get Started
            </Link>
          </div>

          <button
            type="button"
            className="icon-btn landing-menu-btn"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
          >
            {menuOpen ? <IconClose /> : <IconMenu />}
          </button>
        </div>

        <nav
          className={`landing-mobile-menu${menuOpen ? " open" : ""}`}
          aria-label="Mobile navigation"
        >
          <a href="#home" onClick={closeMenu}>Home</a>
          <a href="#features" onClick={closeMenu}>Features</a>
          <a href="#how-it-works" onClick={closeMenu}>How It Works</a>
          <a href="#team" onClick={closeMenu}>Team</a>
          <div className="landing-mobile-actions">
            <Link to="/login" className="btn btn-secondary btn-sm" onClick={closeMenu}>
              Log In
            </Link>
            <Link to="/signup" className="btn btn-primary btn-sm" onClick={closeMenu}>
              Get Started
            </Link>
          </div>
        </nav>
      </header>

      {/* Hero */}
      <section className="hero-wrap">
        <div className="landing-section hero-grid">
          <div>
            <span className="hero-eyebrow">Built for students</span>
            <h1 className="hero-title">
              Check your resume <span>before you apply</span>
            </h1>
            <p className="hero-subtitle">
              Compare your resume against any job description to see an estimated ATS score,
              matched and missing keywords, and missing sections in seconds.
            </p>
            <div className="hero-cta-row">
              <Link to="/signup" className="btn btn-primary btn-lg">
                Get Started
              </Link>
              <Link to="/login" className="btn btn-secondary btn-lg">
                Log In
              </Link>
            </div>
          </div>

          {/* Preview card clearly labelled "Example" */}
          <div className="preview-card" aria-label="Example score preview">
            <div className="preview-top">
              <strong>Resume Check Preview</strong>
              <span className="status-badge badge-amber">Example</span>
            </div>

            <div className="preview-body">
              <div className="score-ring-wrap sm">
                <svg className="score-ring" viewBox="0 0 100 100" aria-hidden="true">
                  <circle cx="50" cy="50" r="42" stroke="#e2e8f0" strokeWidth="10" fill="none" />
                  <circle
                    cx="50"
                    cy="50"
                    r="42"
                    stroke="url(#exampleGrad)"
                    strokeWidth="10"
                    fill="none"
                    strokeLinecap="round"
                    strokeDasharray={`${Math.PI * 84}`}
                    strokeDashoffset={`${Math.PI * 84 * 0.22}`}
                  />
                  <defs>
                    <linearGradient id="exampleGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#4F46E5" />
                      <stop offset="100%" stopColor="#0D9488" />
                    </linearGradient>
                  </defs>
                </svg>
                <div className="score-ring-center">
                  <span className="score-ring-value">78</span>
                  <span className="score-ring-label">Example / 100</span>
                </div>
              </div>

              <div className="preview-bars">
                <div>
                  <div className="mini-bar-row"><span>Keywords</span><span>38/50</span></div>
                  <div className="mini-track"><div className="mini-fill fill-indigo" style={{ width: "76%" }} /></div>
                </div>
                <div>
                  <div className="mini-bar-row"><span>Experience &amp; Projects</span><span>20/25</span></div>
                  <div className="mini-track"><div className="mini-fill fill-teal" style={{ width: "80%" }} /></div>
                </div>
                <div>
                  <div className="mini-bar-row"><span>Sections</span><span>12/15</span></div>
                  <div className="mini-track"><div className="mini-fill fill-amber" style={{ width: "80%" }} /></div>
                </div>
              </div>
            </div>

            <div className="preview-tags">
              <span className="tag tag-matched">rust</span>
              <span className="tag tag-matched">sql</span>
              <span className="tag tag-matched">git</span>
              <span className="tag tag-missing">docker</span>
              <span className="tag tag-section">Missing: Projects</span>
            </div>
          </div>
        </div>
      </section>

      {/* Usage */}
      <section className="landing-section">
        <div className="section-header-center">
          <span className="section-kicker">Why it exists</span>
          <h2>Made for students applying to internships and jobs</h2>
          <p className="subtitle">
            Automated tracking systems filter out good resumes simply because they are missing key
            terms or standard sections.
          </p>
        </div>

        <div className="usage-grid">
          <div className="card usage-card">
            <h3>Who it is for</h3>
            <p className="subtitle">
              College students and recent graduates preparing resumes for internships, campus
              placements, and entry-level roles.
            </p>
          </div>

          <div className="card usage-card accent-teal">
            <h3>What problem it solves</h3>
            <p className="subtitle">
              Shows clear, honest gaps between your resume and a job description so you can improve
              clarity and keyword alignment without guessing or inventing experience.
            </p>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="steps-band">
        <div className="landing-section">
          <div className="section-header-center">
            <span className="section-kicker">How it works</span>
            <h2>Four simple steps</h2>
            <p className="subtitle">Sign up &rarr; Add resume &rarr; Paste job description &rarr; See score and fixes.</p>
          </div>

          <div className="steps-grid">
            {STEPS.map((step) => (
              <div className="step-card" key={step.num}>
                <span className="step-num">{step.num}</span>
                <h3>{step.title}</h3>
                <p className="subtitle">{step.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="landing-section">
        <div className="section-header-center">
          <span className="section-kicker">Features</span>
          <h2>Everything you need to check your resume</h2>
          <p className="subtitle">
            Transparent scoring, private student records, and honest status badges for upcoming tools.
          </p>
        </div>

        <div className="features-grid">
          {FEATURES.map((feat) => (
            <div className="card feature-card" key={feat.title}>
              <div className="section-head" style={{ marginBottom: 0 }}>
                <span className={`feature-icon ${feat.iconClass}`}>{feat.icon}</span>
                {feat.badge && <span className="status-badge status-checking">{feat.badge}</span>}
              </div>
              <h3>{feat.title}</h3>
              <p className="subtitle">{feat.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Team */}
      <section id="team" className="team-band">
        <div className="landing-section">
          <div className="section-header-center">
            <span className="section-kicker">Team</span>
            <h2>Built by our student team</h2>
            <p className="subtitle">Replace the placeholder names, roles, and departments below with your team details.</p>
          </div>

          <div className="team-grid">
            {TEAM_MEMBERS.map((member) => (
              <div className="card team-card" key={member.initials}>
                <div className={`avatar-circle ${member.avatarClass}`}>{member.initials}</div>
                <h3>{member.name}</h3>
                <p className="subtitle">{member.role}</p>
                <span className="status-badge badge-indigo">{member.department}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="landing-footer">
        <div className="landing-footer-inner">
          <div>
            <strong>ATS Resume Checker</strong>
            <p className="footer-note">
              [College] &middot; <Link to="/privacy" className="footer-link">Privacy</Link>
            </p>
          </div>
          <p className="footer-note">
            Note: Scores are estimates based on keyword, section, and formatting checks — not a
            guarantee of hiring outcomes.
          </p>
        </div>
      </footer>
    </div>
  );
}
