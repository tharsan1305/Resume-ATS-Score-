import { useState } from "react";
import { Link } from "react-router-dom";
import { IconCheck, IconLogo } from "../components/Icons.jsx";
import ServerStatus from "../components/ServerStatus.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { friendlyError } from "../lib/api.js";
import { supabase } from "../lib/supabase.js";

export default function ForgotPasswordPage() {
  const { isSupabaseConfigured } = useAuth();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setInfo("");

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Please enter your account email address.");
      return;
    }
    if (!supabase) {
      setError("Supabase is not configured on the frontend.");
      return;
    }

    setSubmitting(true);
    try {
      const redirectTo = `${window.location.origin}/reset-password`;
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
        redirectTo,
      });
      if (resetErr) {
        setError(friendlyError(resetErr.message, "Could not send password reset email."));
        return;
      }
      setInfo(
        "If an account exists for that email, a password reset link has been sent. Open the link to choose a new password."
      );
    } catch (err) {
      setError(friendlyError(err?.message, "Could not send reset email right now."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-split">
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
          <h1>Reset your password</h1>
          <p>We&apos;ll send a secure password recovery link to your registered email address.</p>
          <ul className="auth-points">
            <li>
              <span className="auth-point-icon"><IconCheck size={16} /></span>
              <span>Link handled securely by Supabase Auth</span>
            </li>
            <li>
              <span className="auth-point-icon"><IconCheck size={16} /></span>
              <span>Your saved resumes and checks stay safe</span>
            </li>
          </ul>
        </div>

        <p className="auth-side-note">Passwords and reset tokens are never logged.</p>
      </aside>

      <main className="auth-form-pane">
        <div className="auth-top-bar">
          <Link to="/login" className="hint">&larr; Back to Log In</Link>
          <ServerStatus />
        </div>

        <section className="card auth-form-card">
          <h2>Forgot Password</h2>
          <p className="subtitle">Enter your email ID and we&apos;ll email you a reset link.</p>

          {!isSupabaseConfigured && (
            <div className="alert alert-error" role="alert">
              Supabase is not configured. Check frontend/.env.
            </div>
          )}
          {error && (
            <div className="alert alert-error" role="alert">
              {error}
            </div>
          )}
          {info && (
            <div className="alert alert-info" role="status">
              {info}
            </div>
          )}

          <form className="stacked-form" onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="forgot-email">Email ID</label>
              <input
                id="forgot-email"
                type="email"
                autoComplete="email"
                placeholder="student@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="actions">
              <button type="submit" className="btn-primary" disabled={submitting}>
                {submitting ? "Sending link..." : "Send Reset Link"}
              </button>
            </div>
          </form>

          <p className="form-footer">
            Remembered your password? <Link to="/login">Log In</Link>
          </p>
        </section>
      </main>
    </div>
  );
}
