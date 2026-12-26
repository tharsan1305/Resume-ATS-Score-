import { useEffect, useState } from "react";
import { ACADEMIC_YEARS } from "./profileUtils.js";

export default function AcademicInformationForm({ profile, saving, onSave }) {
  const [dept, setDept] = useState(profile?.dept || "");
  const [collegeName, setCollegeName] = useState(profile?.college_name || "");
  const [sec, setSec] = useState(profile?.sec || "");
  const [sprnNumber, setSprnNumber] = useState(profile?.sprn_number || "");
  const [year, setYear] = useState(profile?.year || "");
  const [graduationYear, setGraduationYear] = useState(profile?.graduation_year || "");
  const [error, setError] = useState("");

  useEffect(() => {
    setDept(profile?.dept || "");
    setCollegeName(profile?.college_name || "");
    setSec(profile?.sec || "");
    setSprnNumber(profile?.sprn_number || "");
    setYear(profile?.year || "");
    setGraduationYear(profile?.graduation_year || "");
    setError("");
  }, [profile]);

  const handleCancel = () => {
    setDept(profile?.dept || "");
    setCollegeName(profile?.college_name || "");
    setSec(profile?.sec || "");
    setSprnNumber(profile?.sprn_number || "");
    setYear(profile?.year || "");
    setGraduationYear(profile?.graduation_year || "");
    setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!dept.trim()) return setError("Please enter your department.");
    if (!sec.trim()) return setError("Please enter your section.");
    if (!sprnNumber.trim()) return setError("Please enter your SPRN number.");
    if (!year.trim()) return setError("Please select your academic year.");

    const res = await onSave({
      dept: dept.trim(),
      college_name: collegeName.trim(),
      sec: sec.trim(),
      sprn_number: sprnNumber.trim(),
      year: year.trim(),
      graduation_year: graduationYear.trim(),
    });
    if (res?.error) setError(res.error);
  };

  return (
    <section className="card">
      <div className="profile-card-head">
        <h2>Academic Information</h2>
        <p className="subtitle">Your university, department, and graduation timeline.</p>
      </div>

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginTop: "0.75rem" }}>
          {error}
        </div>
      )}

      <form className="stacked-form" onSubmit={handleSubmit}>
        <div className="input-grid">
          <div className="field">
            <label htmlFor="academic-college">College / University Name</label>
            <input
              id="academic-college"
              type="text"
              maxLength={150}
              placeholder="e.g., Anna University"
              value={collegeName}
              onChange={(e) => setCollegeName(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="academic-dept">Department</label>
            <input
              id="academic-dept"
              type="text"
              maxLength={60}
              placeholder="e.g., CSE, ECE, IT"
              value={dept}
              onChange={(e) => setDept(e.target.value)}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="academic-sec">Section</label>
            <input
              id="academic-sec"
              type="text"
              maxLength={20}
              placeholder="e.g., A, B, C"
              value={sec}
              onChange={(e) => setSec(e.target.value)}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="academic-sprn">SPRN Number</label>
            <input
              id="academic-sprn"
              type="text"
              maxLength={40}
              placeholder="Enter your SPRN number"
              value={sprnNumber}
              onChange={(e) => setSprnNumber(e.target.value)}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="academic-year">Academic Year</label>
            <select
              id="academic-year"
              value={year}
              onChange={(e) => setYear(e.target.value)}
              required
            >
              <option value="">Select academic year</option>
              {ACADEMIC_YEARS.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="academic-grad-year">Graduation Year</label>
            <input
              id="academic-grad-year"
              type="text"
              maxLength={20}
              placeholder="e.g., 2026"
              value={graduationYear}
              onChange={(e) => setGraduationYear(e.target.value)}
            />
          </div>
        </div>

        <div className="actions">
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? "Saving..." : "Save Academic Info"}
          </button>
          <button type="button" className="btn-secondary" disabled={saving} onClick={handleCancel}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}
