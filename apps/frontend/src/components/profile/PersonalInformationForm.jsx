import { useEffect, useState } from "react";

export default function PersonalInformationForm({ profile, email, saving, onSave }) {
  const [fullName, setFullName] = useState(profile?.full_name || "");
  const [phoneNumber, setPhoneNumber] = useState(profile?.phone_number || "");
  const [location, setLocation] = useState(profile?.location || "");
  const [error, setError] = useState("");

  useEffect(() => {
    setFullName(profile?.full_name || "");
    setPhoneNumber(profile?.phone_number || "");
    setLocation(profile?.location || "");
    setError("");
  }, [profile]);

  const handleCancel = () => {
    setFullName(profile?.full_name || "");
    setPhoneNumber(profile?.phone_number || "");
    setLocation(profile?.location || "");
    setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const name = fullName.trim();
    const phone = phoneNumber.trim();
    const loc = location.trim();

    if (!name) return setError("Please enter your full name.");
    const digits = (phone.match(/\d/g) || []).length;
    if (digits < 7 || digits > 15) {
      return setError("Please enter a valid phone number (7 to 15 digits).");
    }

    const res = await onSave({
      full_name: name,
      phone_number: phone,
      location: loc,
    });
    if (res?.error) setError(res.error);
  };

  return (
    <section className="card">
      <div className="profile-card-head">
        <h2>Personal Information</h2>
        <p className="subtitle">Keep your contact details accurate and up to date.</p>
      </div>

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginTop: "0.75rem" }}>
          {error}
        </div>
      )}

      <form className="stacked-form" onSubmit={handleSubmit}>
        <div className="input-grid">
          <div className="field">
            <label htmlFor="personal-full-name">Full Name</label>
            <input
              id="personal-full-name"
              type="text"
              maxLength={100}
              placeholder="Your full name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="personal-email">Login Email (read-only)</label>
            <input id="personal-email" type="email" value={email || ""} readOnly disabled />
          </div>

          <div className="field">
            <label htmlFor="personal-phone">Phone Number</label>
            <input
              id="personal-phone"
              type="tel"
              maxLength={20}
              placeholder="e.g., 9876543210"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="personal-location">City / Location</label>
            <input
              id="personal-location"
              type="text"
              maxLength={120}
              placeholder="e.g., Bengaluru, India"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            />
          </div>
        </div>

        <div className="actions">
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? "Saving..." : "Save Personal Info"}
          </button>
          <button type="button" className="btn-secondary" disabled={saving} onClick={handleCancel}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}
