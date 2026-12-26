import { Link } from "react-router-dom";
import { IconLogo } from "../components/Icons.jsx";
import { useAuth } from "../context/AuthContext.jsx";

export default function PrivacyPage() {
  const { user } = useAuth();
  const homePath = user ? (user.role === "admin" ? "/admin" : "/dashboard") : "/";

  return (
    <div className="simple-page">
      <header className="landing-nav">
        <div className="landing-nav-inner">
          <Link to={homePath} className="brand-link">
            <span className="brand-icon">
              <IconLogo size={20} />
            </span>
            <span>ATS Resume Checker</span>
          </Link>
          <div className="landing-nav-cta" style={{ display: "flex" }}>
            <Link to={homePath} className="btn btn-secondary btn-sm">
              {user ? "Back to App" : "Back to Home"}
            </Link>
          </div>
        </div>
      </header>

      <main className="container-privacy">
        <header className="page-head">
          <div>
            <h1>Privacy &amp; Data Protection</h1>
            <p className="subtitle">
              A clear, honest explanation of what this app saves, where it lives, and how it is protected.
            </p>
          </div>
        </header>

        <section className="card">
          <h2>What information is collected &amp; why</h2>
          <ul className="privacy-list">
            <li>
              <strong>Student profile:</strong> Full name, department, section, SPRN number,
              academic year, phone number, and email ID — used to identify your account and support
              college administration.
            </li>
            <li>
              <strong>Resumes &amp; job descriptions:</strong> Uploaded PDF/DOCX extracted text (or
              pasted text) and job descriptions — needed to calculate your estimated ATS score and
              keyword gaps.
            </li>
            <li>
              <strong>Results &amp; usage counts:</strong> Score breakdowns, matched/missing
              keywords, recommendations, AI corrections you generate, and hourly AI request counts
              (no resume text is stored in the rate-limit table).
            </li>
          </ul>
        </section>

        <section className="card">
          <h2>Where files are stored &amp; who can see them</h2>
          <ul className="privacy-list">
            <li>
              <strong>Database:</strong> Stored in Supabase PostgreSQL with Row Level Security (RLS)
              enabled on all tables. Every backend query filters by your verified login user ID.
            </li>
            <li>
              <strong>Uploaded files:</strong> When private Supabase Storage is configured on the
              server, PDF/DOCX files are archived inside a <strong>private</strong> bucket scoped to
              your user ID — never exposed as public URLs.
            </li>
            <li>
              <strong>Visibility:</strong> You can view and delete your own data. Authorized college
              admins may view student profiles, resumes, and results in read-only mode. Other
              students cannot access your records.
            </li>
          </ul>
        </section>

        <section className="card">
          <h2>External AI processing &amp; your control</h2>
          <ul className="privacy-list">
            <li>
              AI corrections only run after you explicitly check the consent disclosure box. When
              enabled, your resume and job description text are sent to the configured external AI
              provider, wrapped strictly as untrusted data (never as instructions).
            </li>
            <li>
              Passwords, login tokens, API keys, and resume contents are <strong>never logged</strong>.
              Secrets live only on the server.
            </li>
            <li>
              You can permanently delete any saved check — including its linked resume, job
              description, and archived file — using the <strong>Delete</strong> button on your
              Dashboard or Result page.
            </li>
            <li>
              ATS scores and suggestions are <strong>estimates only</strong> and do not guarantee
              shortlisting or hiring outcomes.
            </li>
          </ul>
        </section>
      </main>
    </div>
  );
}
