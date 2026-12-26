import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { IconCheck, IconEye, IconLogo } from "../components/Icons.jsx";
import ServerStatus from "../components/ServerStatus.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { friendlyError } from "../lib/api.js";

export default function SignupPage() {
  const { signUp, isSupabaseConfigured } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState("");
  const [dept, setDept] = useState("");
  const [sec, setSec] = useState("");
  const [sprnNumber, setSprnNumber] = useState("");
  const [year, setYear] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    const profile = {
      full_name: fullName.trim(),
      dept: dept.trim(),
      sec: sec.trim(),
      sprn_number: sprnNumber.trim(),
      year: year.trim(),
      phone_number: phoneNumber.trim(),
    };
    const trimmedEmail = email.trim();

    if (!profile.full_name) return setError("Please enter your full name.");
    if (!profile.dept) return setError("Please enter your department.");
    if (!profile.sec) return setError("Please enter your section.");
    if (!profile.sprn_number) return setError("Please enter your SPRN number.");
    if (!profile.year) return setError("Please select your year.");

    const digits = (profile.phone_number.match(/\d/g) || []).length;
    if (digits < 7 || digits > 15) {
      return setError("Please enter a valid phone number (7 to 15 digits).");
    }
    if (!trimmedEmail) return setError("Please enter your email ID.");
    if (!password || password.length < 6) {
      return setError("Password must be at least 6 characters long.");
    }
    if (password !== confirmPassword) {
      return setError("Passwords do not match. Please re-enter them.");
    }

    setSubmitting(true);
    try {
      const data = await signUp(trimmedEmail, password, profile);
      setPassword("");
      setConfirmPassword("");

      if (data?.session?.access_token) {
        navigate("/dashboard", { replace: true });
      } else {
        setError(
          "Account was created, but automatic login is blocked because 'Confirm email' is ON in Supabase. Turn OFF 'Confirm email' in Supabase -> Authentication -> Sign In / Providers -> Email, then log in."
        );
      }
    } catch (err) {
      setError(
        friendlyError(err?.message, "Sign up failed. Please check your details and try again.")
      );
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
          <h1>Create your student account</h1>
          <p>
            Save your resume checks privately, track your latest and best scores, and compare every
            application before you apply.
          </p>
          <ul className="auth-points">
            <li>
              <span className="auth-point-icon"><IconCheck size={16} /></span>
              <span>Keyword &amp; section score out of 100</span>
            </li>
            <li>
              <span className="auth-point-icon"><IconCheck size={16} /></span>
              <span>Student-only access protected by login token &amp; RLS</span>
            </li>
            <li>
              <span className="auth-point-icon"><IconCheck size={16} /></span>
              <span>Delete your saved resumes and checks anytime</span>
            </li>
          </ul>
        </div>

        <p className="auth-side-note">
          Passwords, tokens, and resume text are never logged.
        </p>
      </aside>

      {/* Form side */}
      <main className="auth-form-pane">
        <div className="auth-top-bar wide">
          <Link to="/" className="hint">&larr; Back to Home</Link>
          <ServerStatus />
        </div>

        <section className="card auth-form-card wide">
          <h2>Sign Up</h2>
          <p className="subtitle">Fill in your student details and create your login credentials.</p>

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
            {/* Group 1: Student details */}
            <div className="form-group-box">
              <h3 className="form-group-title">Student details</h3>
              <div className="input-grid">
                <div className="field">
                  <label htmlFor="signup-name">Full Name</label>
                  <input
                    id="signup-name"
                    type="text"
                    autoComplete="name"
                    maxLength={100}
                    placeholder="Your full name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                  />
                </div>

                <div className="field">
                  <label htmlFor="signup-dept">Department</label>
                  <input
                    id="signup-dept"
                    type="text"
                    maxLength={60}
                    placeholder="e.g., CSE, ECE, IT"
                    value={dept}
                    onChange={(e) => setDept(e.target.value)}
                    required
                  />
                </div>

                <div className="field">
                  <label htmlFor="signup-sec">Section</label>
                  <input
                    id="signup-sec"
                    type="text"
                    maxLength={20}
                    placeholder="e.g., A, B, C"
                    value={sec}
                    onChange={(e) => setSec(e.target.value)}
                    required
                  />
                </div>

                <div className="field">
                  <label htmlFor="signup-sprn">SPRN Number</label>
                  <input
                    id="signup-sprn"
                    type="text"
                    maxLength={40}
                    placeholder="Enter your SPRN number"
                    value={sprnNumber}
                    onChange={(e) => setSprnNumber(e.target.value)}
                    required
                  />
                </div>

                <div className="field">
                  <label htmlFor="signup-year">Year</label>
                  <select
                    id="signup-year"
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    required
                  >
                    <option value="">Select year</option>
                    <option value="1st Year">1st Year</option>
                    <option value="2nd Year">2nd Year</option>
                    <option value="3rd Year">3rd Year</option>
                    <option value="4th Year">4th Year</option>
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="signup-phone">Phone Number</label>
                  <input
                    id="signup-phone"
                    type="tel"
                    autoComplete="tel"
                    maxLength={20}
                    placeholder="e.g., 9876543210"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    required
                  />
                </div>
              </div>
            </div>

            {/* Group 2: Account */}
            <div className="form-group-box">
              <h3 className="form-group-title">Account</h3>
              <div className="field form-spacing">
                <label htmlFor="signup-email">Email ID</label>
                <input
                  id="signup-email"
                  type="email"
                  autoComplete="email"
                  placeholder="student@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="input-grid">
                <div className="field">
                  <label htmlFor="signup-password">Password</label>
                  <div className="password-wrap">
                    <input
                      id="signup-password"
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
                  <label htmlFor="signup-confirm">Confirm Password</label>
                  <div className="password-wrap">
                    <input
                      id="signup-confirm"
                      type={showConfirm ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder="Re-enter password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                    />
                    <button
                      type="button"
                      className="password-toggle"
                      aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}
                      onClick={() => setShowConfirm((v) => !v)}
                    >
                      <IconEye off={showConfirm} />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="alert alert-info" style={{ margin: 0 }}>
              <strong>Privacy notice:</strong> We save your profile details, resumes, job
              descriptions, and check results. College admins may view them.{" "}
              <Link to="/privacy">Read privacy details</Link>.
            </div>

            <div className="actions">
              <button type="submit" className="btn-primary" disabled={submitting}>
                {submitting ? "Creating account..." : "Create Account"}
              </button>
              <span className="hint">Passwords and tokens are never logged.</span>
            </div>
          </form>

          <p className="form-footer">
            Already have an account? <Link to="/login">Log In</Link>
          </p>
        </section>
      </main>
    </div>
  );
}
