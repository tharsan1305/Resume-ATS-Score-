import { useCallback, useEffect, useState } from "react";
import AppShell from "../components/AppShell.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { apiRequest, friendlyError } from "../lib/api.js";

const YEARS = ["1st Year", "2nd Year", "3rd Year", "4th Year"];

export default function ProfilePage() {
  const { user, token } = useAuth();

  const [fullName, setFullName] = useState("");
  const [dept, setDept] = useState("");
  const [sec, setSec] = useState("");
  const [sprnNumber, setSprnNumber] = useState("");
  const [year, setYear] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [email, setEmail] = useState(user?.email || "");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [hasRecord, setHasRecord] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await apiRequest("/api/profile", { token });
      if (!res.ok) {
        setError(
          friendlyError(
            res.data?.error,
            "Could not load your profile. Make sure db/schema.sql has been run in Supabase."
          )
        );
        return;
      }

      if (res.data && res.data.user_id) {
        setFullName(res.data.full_name || "");
        setDept(res.data.dept || "");
        setSec(res.data.sec || "");
        setSprnNumber(res.data.sprn_number || "");
        setYear(res.data.year || "");
        setPhoneNumber(res.data.phone_number || "");
        setEmail(res.data.email || user?.email || "");
        setHasRecord(true);
      } else {
        setEmail(user?.email || "");
        setHasRecord(false);
      }
    } catch (err) {
      setError(friendlyError(err?.message, "Could not reach the server to load your profile."));
    } finally {
      setLoading(false);
    }
  }, [token, user?.email]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setInfo("");

    const payload = {
      full_name: fullName.trim(),
      dept: dept.trim(),
      sec: sec.trim(),
      sprn_number: sprnNumber.trim(),
      year: year.trim(),
      phone_number: phoneNumber.trim(),
    };

    if (!payload.full_name) return setError("Please enter your full name.");
    if (!payload.dept) return setError("Please enter your department.");
    if (!payload.sec) return setError("Please enter your section.");
    if (!payload.sprn_number) return setError("Please enter your SPRN number.");
    if (!payload.year) return setError("Please select your year.");

    const digits = (payload.phone_number.match(/\d/g) || []).length;
    if (digits < 7 || digits > 15) {
      return setError("Please enter a valid phone number (7 to 15 digits).");
    }

    setSaving(true);
    try {
      const res = await apiRequest("/api/profile", {
        method: "PUT",
        token,
        body: payload,
      });

      if (!res.ok) {
        setError(friendlyError(res.data?.error, "Could not save your profile."));
        return;
      }

      setFullName(res.data.full_name || "");
      setDept(res.data.dept || "");
      setSec(res.data.sec || "");
      setSprnNumber(res.data.sprn_number || "");
      setYear(res.data.year || "");
      setPhoneNumber(res.data.phone_number || "");
      setEmail(res.data.email || user?.email || "");
      setHasRecord(true);
      setInfo("Profile saved to database.");
    } catch (err) {
      setError(friendlyError(err?.message, "Could not reach the server to save your profile."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell>
      <header className="page-head">
        <div>
          <h1>Student Profile</h1>
          <p className="subtitle">View and update your saved student details.</p>
        </div>
        <span className={`status-badge ${hasRecord ? "status-ok" : "status-checking"}`}>
          {loading ? "Loading..." : hasRecord ? "Saved in DB" : "Not saved yet"}
        </span>
      </header>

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

      <section className="card">
        {loading ? (
          <div className="empty-state">
            <div className="spinner" aria-hidden="true" />
            <p className="subtitle">Loading your profile...</p>
          </div>
        ) : (
          <form className="stacked-form" style={{ marginTop: 0 }} onSubmit={handleSubmit}>
            <div className="input-grid">
              <div className="field">
                <label htmlFor="profile-name">Full Name</label>
                <input
                  id="profile-name"
                  type="text"
                  maxLength={100}
                  placeholder="Your full name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="profile-dept">Department</label>
                <input
                  id="profile-dept"
                  type="text"
                  maxLength={60}
                  placeholder="e.g., CSE, ECE, IT"
                  value={dept}
                  onChange={(e) => setDept(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="profile-sec">Section</label>
                <input
                  id="profile-sec"
                  type="text"
                  maxLength={20}
                  placeholder="e.g., A, B, C"
                  value={sec}
                  onChange={(e) => setSec(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="profile-sprn">SPRN Number</label>
                <input
                  id="profile-sprn"
                  type="text"
                  maxLength={40}
                  placeholder="Enter your SPRN number"
                  value={sprnNumber}
                  onChange={(e) => setSprnNumber(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="profile-year">Year</label>
                <select
                  id="profile-year"
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  required
                >
                  <option value="">Select year</option>
                  {YEARS.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="profile-phone">Phone Number</label>
                <input
                  id="profile-phone"
                  type="tel"
                  maxLength={20}
                  placeholder="e.g., 9876543210"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="profile-email">Email ID (login email)</label>
              <input id="profile-email" type="email" value={email} readOnly disabled />
            </div>

            <div className="actions">
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? "Saving..." : "Save Profile"}
              </button>
              <span className="hint">
                Only you can edit your profile. College admins may view it.
              </span>
            </div>
          </form>
        )}
      </section>
    </AppShell>
  );
}
