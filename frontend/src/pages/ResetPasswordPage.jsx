import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { IconEye, IconLogo } from "../components/Icons.jsx";
import ServerStatus from "../components/ServerStatus.jsx";
import { friendlyError } from "../lib/api.js";
import { supabase } from "../lib/supabase.js";

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setInfo("");

    if (!password || password.length < 6) {
      setError("New password must be at least 6 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (!supabase) {
      setError("Supabase is not configured on the frontend.");
      return;
    }

    setSubmitting(true);
    try {
      const { error: updateErr } = await supabase.auth.updateUser({ password });
      if (updateErr) {
        setError(
          friendlyError(
            updateErr.message,
            "Could not update password. Open the recovery link from your email again."
          )
        );
        return;
      }
      setPassword("");
      setConfirmPassword("");
      setInfo("Password updated! Redirecting to login...");
      setTimeout(() => navigate("/login", { replace: true }), 1400);
    } catch (err) {
      setError(friendlyError(err?.message, "Could not update password."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="loading-screen">
      <section className="card auth-form-card">
        <div className="section-head">
          <Link to="/" className="brand-link">
            <span className="brand-icon"><IconLogo size={20} /></span>
            <span>ATS Resume Checker</span>
          </Link>
          <ServerStatus />
        </div>

        <h2>Set New Password</h2>
        <p className="subtitle">Choose a strong password (at least 6 characters).</p>

        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {info && <div className="alert alert-info" role="status">{info}</div>}

        <form className="stacked-form" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="reset-password">New Password</label>
            <div className="password-wrap">
              <input
                id="reset-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                placeholder="At least 6 characters"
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

          <div className="field">
            <label htmlFor="reset-confirm">Confirm New Password</label>
            <input
              id="reset-confirm"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              placeholder="Re-enter password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </div>

          <div className="actions">
            <button type="submit" className="btn-primary" disabled={submitting}>
              {submitting ? "Updating..." : "Update Password"}
            </button>
            <Link to="/login" className="btn btn-secondary">Back to Log In</Link>
          </div>
        </form>
      </section>
    </main>
  );
}
