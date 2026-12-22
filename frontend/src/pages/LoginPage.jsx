import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { IconCheck, IconEye, IconLogo } from "../components/Icons.jsx";
import ServerStatus from "../components/ServerStatus.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { friendlyError } from "../lib/api.js";

export default function LoginPage() {
  const { signIn, isSupabaseConfigured } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError("Please enter both your email and password.");
      return;
    }

    setSubmitting(true);
    try {
      const verified = await signIn(trimmedEmail, password);
      setPassword("");
      navigate(verified?.role === "admin" ? "/admin" : "/dashboard", { replace: true });
    } catch (err) {
      setError(friendlyError(err?.message, "Login failed. Check your email and password."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-split">
      {/* Coloured info panel */}
      <aside className="auth-side">
        <div>
          <Link to="/" className="brand-link">
            <span className="brand-icon">
              <IconLogo size={20} />
            </span>
            <span>ATS Resume Checker</span>
          </Link>
        </div>

        <div>
          <h1>Check your resume before you apply</h1>
          <p>
            See how well your resume matches a job description with clear scores, keywords, and
            actionable gaps.
          </p>
          <ul className="auth-points">
            <li>
              <span className="auth-point-icon"><IconCheck size={16} /></span>
              <span>Estimated ATS score out of 100</span>
            </li>
            <li>
              <span className="auth-point-icon"><IconCheck size={16} /></span>
              <span>Matched &amp; missing keywords highlighted clearly</span>
            </li>
            <li>
              <span className="auth-point-icon"><IconCheck size={16} /></span>
              <span>Private dashboard history saved to your account</span>
            </li>
          </ul>
        </div>

        <p className="auth-side-note">
          Scores are estimates. Passwords, tokens, and resume text are never logged.
        </p>
      </aside>

      {/* Form side */}
      <main className="auth-form-pane">
        <div className="auth-top-bar">
          <Link to="/" className="hint">&larr; Back to Home</Link>
          <ServerStatus />
        </div>

        <section className="card auth-form-card">
          <h2>Welcome back</h2>
          <p className="subtitle">Log in with your student account email and password.</p>

          {!isSupabaseConfigured && (
            <div className="alert alert-error" role="alert">
              Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in
              frontend/.env.
            </div>
          )}

          {error && (
            <div className="alert alert-error" role="alert">
              {error}
            </div>
          )}

          <form className="stacked-form" onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="login-email">Email ID</label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                placeholder="student@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="login-password">Password</label>
              <div className="password-wrap">
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((v) => !v)}
                >
                  <IconEye off={showPassword} />
                </button>
              </div>
            </div>

            <div className="actions">
              <button type="submit" className="btn-primary" disabled={submitting}>
                {submitting ? "Logging in..." : "Log In"}
              </button>
              <span className="hint">Passwords and tokens are never logged.</span>
            </div>
          </form>

          <p className="form-footer">
            <Link to="/forgot-password">Forgot password?</Link>
          </p>
          <p className="form-footer" style={{ marginTop: "0.5rem" }}>
            Don&apos;t have an account yet? <Link to="/signup">Sign Up</Link>
          </p>
        </section>
      </main>
    </div>
  );
}
