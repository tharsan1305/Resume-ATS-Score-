import { useCallback, useEffect, useRef, useState } from "react";
import AppShell from "../components/AppShell.jsx";
import AcademicInformationForm from "../components/profile/AcademicInformationForm.jsx";
import CareerPreferencesForm from "../components/profile/CareerPreferencesForm.jsx";
import CertificationManager from "../components/profile/CertificationManager.jsx";
import ExperienceManager from "../components/profile/ExperienceManager.jsx";
import PersonalInformationForm from "../components/profile/PersonalInformationForm.jsx";
import ProfileCompletionCard from "../components/profile/ProfileCompletionCard.jsx";
import ProfileHeader from "../components/profile/ProfileHeader.jsx";
import ProjectManager from "../components/profile/ProjectManager.jsx";
import SkillsManager from "../components/profile/SkillsManager.jsx";
import SocialProfilesForm from "../components/profile/SocialProfilesForm.jsx";
import { getSafeHref } from "../components/profile/profileUtils.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { apiRequest, friendlyError } from "../lib/api.js";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "personal", label: "Personal Information" },
  { id: "academic", label: "Academic Information" },
  { id: "social", label: "Social Profiles" },
  { id: "skills", label: "Technical Skills" },
  { id: "certifications", label: "Certifications" },
  { id: "projects", label: "Projects" },
  { id: "experience", label: "Experience" },
  { id: "career", label: "Career Preferences" },
];

const EMPTY_PROFILE = {
  full_name: "",
  dept: "",
  sec: "",
  sprn_number: "",
  year: "",
  phone_number: "",
  email: "",
  college_name: "",
  graduation_year: "",
  location: "",
  target_job_role: "",
  preferred_industry: "",
  preferred_location: "",
  employment_type: "",
  career_objective: "",
  internship_preference: "",
  preferred_tech_stack: "",
};

export default function ProfilePage() {
  const { user, token } = useAuth();
  const { showToast } = useToast();

  const tabRefs = useRef({});
  const [activeTab, setActiveTab] = useState("overview");
  const [profile, setProfile] = useState({ ...EMPTY_PROFILE, email: user?.email || "" });
  const [hasRecord, setHasRecord] = useState(false);
  const [socialLinks, setSocialLinks] = useState({});
  const [skills, setSkills] = useState([]);
  const [certifications, setCertifications] = useState([]);
  const [projects, setProjects] = useState([]);
  const [experiences, setExperiences] = useState([]);
  const [completion, setCompletion] = useState(null);

  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingSocial, setSavingSocial] = useState(false);
  const [error, setError] = useState("");

  const refreshCompletion = useCallback(async () => {
    try {
      const res = await apiRequest("/api/profile/completion", { token });
      if (res.ok && res.data) {
        setCompletion(res.data);
      }
    } catch {
      // Non-fatal; completion card retains last known data.
    }
  }, [token]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [pRes, sRes, skRes, cRes, prRes, exRes, compRes] = await Promise.all([
        apiRequest("/api/profile", { token }),
        apiRequest("/api/profile/social-links", { token }),
        apiRequest("/api/profile/skills", { token }),
        apiRequest("/api/profile/certifications", { token }),
        apiRequest("/api/profile/projects", { token }),
        apiRequest("/api/profile/experience", { token }),
        apiRequest("/api/profile/completion", { token }),
      ]);

      if (!pRes.ok) {
        setError(
          friendlyError(
            pRes.data?.error,
            "Could not load your profile. Make sure database migrations have been run."
          )
        );
      } else if (pRes.data && pRes.data.user_id) {
        setProfile({ ...EMPTY_PROFILE, ...pRes.data });
        setHasRecord(true);
      } else {
        setProfile({ ...EMPTY_PROFILE, email: user?.email || "" });
        setHasRecord(false);
      }

      if (sRes.ok && sRes.data) setSocialLinks(sRes.data);
      if (skRes.ok && Array.isArray(skRes.data)) setSkills(skRes.data);
      if (cRes.ok && Array.isArray(cRes.data)) setCertifications(cRes.data);
      if (prRes.ok && Array.isArray(prRes.data)) setProjects(prRes.data);
      if (exRes.ok && Array.isArray(exRes.data)) setExperiences(exRes.data);
      if (compRes.ok && compRes.data) setCompletion(compRes.data);
    } catch (err) {
      setError(friendlyError(err?.message, "Could not reach the server to load your profile."));
    } finally {
      setLoading(false);
    }
  }, [token, user?.email]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveProfilePatch = async (patch) => {
    const merged = {
      full_name: profile.full_name || "",
      dept: profile.dept || "",
      sec: profile.sec || "",
      sprn_number: profile.sprn_number || "",
      year: profile.year || "",
      phone_number: profile.phone_number || "",
      college_name: profile.college_name || "",
      graduation_year: profile.graduation_year || "",
      location: profile.location || "",
      target_job_role: profile.target_job_role || "",
      preferred_industry: profile.preferred_industry || "",
      preferred_location: profile.preferred_location || "",
      employment_type: profile.employment_type || "",
      career_objective: profile.career_objective || "",
      internship_preference: profile.internship_preference || "",
      preferred_tech_stack: profile.preferred_tech_stack || "",
      ...patch,
    };

    const missingBase = [];
    if (!merged.full_name.trim()) missingBase.push("Full Name (Personal Information)");
    if (!merged.phone_number.trim()) missingBase.push("Phone Number (Personal Information)");
    if (!merged.dept.trim()) missingBase.push("Department (Academic Information)");
    if (!merged.sec.trim()) missingBase.push("Section (Academic Information)");
    if (!merged.sprn_number.trim()) missingBase.push("SPRN Number (Academic Information)");
    if (!merged.year.trim()) missingBase.push("Academic Year (Academic Information)");

    if (missingBase.length > 0) {
      const msg = `Before saving, please fill required fields: ${missingBase.join(", ")}.`;
      return { error: msg };
    }

    setSavingProfile(true);
    try {
      const res = await apiRequest("/api/profile", {
        method: "PUT",
        token,
        body: merged,
      });
      if (!res.ok) {
        return { error: friendlyError(res.data?.error, "Could not save your profile.") };
      }
      setProfile({ ...EMPTY_PROFILE, ...res.data });
      setHasRecord(true);
      showToast("Profile updated successfully.", "success");
      await refreshCompletion();
      return { ok: true };
    } catch (err) {
      return { error: friendlyError(err?.message, "Could not reach the server.") };
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveSocial = async (payload) => {
    setSavingSocial(true);
    try {
      const res = await apiRequest("/api/profile/social-links", {
        method: "PUT",
        token,
        body: payload,
      });
      if (!res.ok) {
        return { error: friendlyError(res.data?.error, "Could not save social profiles.") };
      }
      setSocialLinks(res.data);
      showToast("Social profiles saved.", "success");
      await refreshCompletion();
      return { ok: true };
    } catch (err) {
      return { error: friendlyError(err?.message, "Could not reach the server.") };
    } finally {
      setSavingSocial(false);
    }
  };

  const handleAddSkill = async (payload) => {
    try {
      const res = await apiRequest("/api/profile/skills", {
        method: "POST",
        token,
        body: payload,
      });
      if (!res.ok) {
        return { error: friendlyError(res.data?.error, "Could not add skill.") };
      }
      setSkills((prev) => [...prev, res.data]);
      showToast(`Added "${res.data.skill_name}".`, "success");
      await refreshCompletion();
      return { ok: true };
    } catch (err) {
      return { error: friendlyError(err?.message, "Could not reach the server.") };
    }
  };

  const handleDeleteSkill = async (id) => {
    try {
      const res = await apiRequest(`/api/profile/skills/${id}`, {
        method: "DELETE",
        token,
      });
      if (!res.ok) {
        showToast(friendlyError(res.data?.error, "Could not delete skill."), "error");
        return;
      }
      setSkills((prev) => prev.filter((s) => s.id !== id));
      showToast("Skill removed.", "info");
      await refreshCompletion();
    } catch (err) {
      showToast(friendlyError(err?.message, "Could not reach the server."), "error");
    }
  };

  const handleCreateCert = async (payload) => {
    try {
      const res = await apiRequest("/api/profile/certifications", {
        method: "POST",
        token,
        body: payload,
      });
      if (!res.ok) {
        return { error: friendlyError(res.data?.error, "Could not add certification.") };
      }
      setCertifications((prev) => [res.data, ...prev]);
      showToast("Certification added.", "success");
      await refreshCompletion();
      return { ok: true };
    } catch (err) {
      return { error: friendlyError(err?.message, "Could not reach the server.") };
    }
  };

  const handleUpdateCert = async (id, payload) => {
    try {
      const res = await apiRequest(`/api/profile/certifications/${id}`, {
        method: "PUT",
        token,
        body: payload,
      });
      if (!res.ok) {
        return { error: friendlyError(res.data?.error, "Could not update certification.") };
      }
      setCertifications((prev) => prev.map((c) => (c.id === id ? res.data : c)));
      showToast("Certification updated.", "success");
      await refreshCompletion();
      return { ok: true };
    } catch (err) {
      return { error: friendlyError(err?.message, "Could not reach the server.") };
    }
  };

  const handleDeleteCert = async (id) => {
    try {
      const res = await apiRequest(`/api/profile/certifications/${id}`, {
        method: "DELETE",
        token,
      });
      if (!res.ok) {
        showToast(friendlyError(res.data?.error, "Could not delete certification."), "error");
        return;
      }
      setCertifications((prev) => prev.filter((c) => c.id !== id));
      showToast("Certification deleted.", "info");
      await refreshCompletion();
    } catch (err) {
      showToast(friendlyError(err?.message, "Could not reach the server."), "error");
    }
  };

  const handleCreateProject = async (payload) => {
    try {
      const res = await apiRequest("/api/profile/projects", {
        method: "POST",
        token,
        body: payload,
      });
      if (!res.ok) {
        return { error: friendlyError(res.data?.error, "Could not add project.") };
      }
      setProjects((prev) => [res.data, ...prev]);
      showToast("Project added.", "success");
      await refreshCompletion();
      return { ok: true };
    } catch (err) {
      return { error: friendlyError(err?.message, "Could not reach the server.") };
    }
  };

  const handleUpdateProject = async (id, payload) => {
    try {
      const res = await apiRequest(`/api/profile/projects/${id}`, {
        method: "PUT",
        token,
        body: payload,
      });
      if (!res.ok) {
        return { error: friendlyError(res.data?.error, "Could not update project.") };
      }
      setProjects((prev) => prev.map((p) => (p.id === id ? res.data : p)));
      showToast("Project updated.", "success");
      await refreshCompletion();
      return { ok: true };
    } catch (err) {
      return { error: friendlyError(err?.message, "Could not reach the server.") };
    }
  };

  const handleDeleteProject = async (id) => {
    try {
      const res = await apiRequest(`/api/profile/projects/${id}`, {
        method: "DELETE",
        token,
      });
      if (!res.ok) {
        showToast(friendlyError(res.data?.error, "Could not delete project."), "error");
        return;
      }
      setProjects((prev) => prev.filter((p) => p.id !== id));
      showToast("Project deleted.", "info");
      await refreshCompletion();
    } catch (err) {
      showToast(friendlyError(err?.message, "Could not reach the server."), "error");
    }
  };

  const handleCreateExp = async (payload) => {
    try {
      const res = await apiRequest("/api/profile/experience", {
        method: "POST",
        token,
        body: payload,
      });
      if (!res.ok) {
        return { error: friendlyError(res.data?.error, "Could not add experience.") };
      }
      setExperiences((prev) => [res.data, ...prev]);
      showToast("Experience added.", "success");
      return { ok: true };
    } catch (err) {
      return { error: friendlyError(err?.message, "Could not reach the server.") };
    }
  };

  const handleUpdateExp = async (id, payload) => {
    try {
      const res = await apiRequest(`/api/profile/experience/${id}`, {
        method: "PUT",
        token,
        body: payload,
      });
      if (!res.ok) {
        return { error: friendlyError(res.data?.error, "Could not update experience.") };
      }
      setExperiences((prev) => prev.map((e) => (e.id === id ? res.data : e)));
      showToast("Experience updated.", "success");
      return { ok: true };
    } catch (err) {
      return { error: friendlyError(err?.message, "Could not reach the server.") };
    }
  };

  const handleDeleteExp = async (id) => {
    try {
      const res = await apiRequest(`/api/profile/experience/${id}`, {
        method: "DELETE",
        token,
      });
      if (!res.ok) {
        showToast(friendlyError(res.data?.error, "Could not delete experience."), "error");
        return;
      }
      setExperiences((prev) => prev.filter((e) => e.id !== id));
      showToast("Experience deleted.", "info");
    } catch (err) {
      showToast(friendlyError(err?.message, "Could not reach the server."), "error");
    }
  };

  const savedSocialCount = [
    socialLinks?.linkedin_url,
    socialLinks?.github_url,
    socialLinks?.aws_builder_id,
    socialLinks?.aws_builder_profile_url,
    socialLinks?.leetcode_url,
    socialLinks?.hackerrank_url,
    socialLinks?.codechef_url,
    socialLinks?.geeksforgeeks_url,
    socialLinks?.portfolio_url,
    socialLinks?.personal_website_url,
  ].filter((v) => v && String(v).trim()).length;

  const summarySocialLinks = [
    { label: "LinkedIn", href: getSafeHref(socialLinks?.linkedin_url) },
    { label: "GitHub", href: getSafeHref(socialLinks?.github_url) },
    { label: "AWS Builder", href: getSafeHref(socialLinks?.aws_builder_profile_url) },
    { label: "LeetCode", href: getSafeHref(socialLinks?.leetcode_url) },
    { label: "HackerRank", href: getSafeHref(socialLinks?.hackerrank_url) },
    { label: "CodeChef", href: getSafeHref(socialLinks?.codechef_url) },
    { label: "GeeksforGeeks", href: getSafeHref(socialLinks?.geeksforgeeks_url) },
    { label: "Portfolio", href: getSafeHref(socialLinks?.portfolio_url) },
    { label: "Website", href: getSafeHref(socialLinks?.personal_website_url) },
  ].filter((x) => Boolean(x.href));

  const handleTabKeyDown = (e, index) => {
    let nextIndex = null;
    if (e.key === "ArrowRight") nextIndex = (index + 1) % TABS.length;
    else if (e.key === "ArrowLeft") nextIndex = (index - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") nextIndex = 0;
    else if (e.key === "End") nextIndex = TABS.length - 1;

    if (nextIndex === null) return;
    e.preventDefault();
    const nextTab = TABS[nextIndex];
    setActiveTab(nextTab.id);
    const btn = tabRefs.current[nextTab.id];
    if (btn) {
      btn.focus();
      btn.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }
  };

  return (
    <AppShell>
      <div className="profile-page-stack">
        <ProfileHeader
          profile={profile}
          socialLinks={socialLinks}
          email={profile.email || user?.email || ""}
          hasRecord={hasRecord}
          loading={loading}
        />

        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}

        <div className="profile-tabs" role="tablist" aria-label="Profile sections">
          {TABS.map((tab, index) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                id={`profile-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls="profile-tabpanel"
                tabIndex={isActive ? 0 : -1}
                className={`profile-tab-btn ${isActive ? "active" : ""}`}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, index)}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div
          id="profile-tabpanel"
          role="tabpanel"
          aria-labelledby={`profile-tab-${activeTab}`}
          aria-busy={loading}
          className="profile-tabpanel"
        >
        {activeTab === "overview" && (
          <div className="profile-overview-stack">
            <ProfileCompletionCard
              completion={completion}
              loading={loading}
              onSelectTab={setActiveTab}
            />

            <div className="profile-summary-stats">
              <button type="button" className="card profile-stat-card" onClick={() => setActiveTab("social")}>
                <span className="hint">Developer Profiles</span>
                <strong>{loading ? "—" : savedSocialCount}</strong>
                <span className="profile-section-cta">Manage links <span aria-hidden="true">→</span></span>
              </button>
              <button type="button" className="card profile-stat-card" onClick={() => setActiveTab("skills")}>
                <span className="hint">Technical Skills</span>
                <strong>{loading ? "—" : skills.length}</strong>
                <span className="profile-section-cta">Manage skills <span aria-hidden="true">→</span></span>
              </button>
              <button type="button" className="card profile-stat-card" onClick={() => setActiveTab("certifications")}>
                <span className="hint">Certifications</span>
                <strong>{loading ? "—" : certifications.length}</strong>
                <span className="profile-section-cta">Manage certs <span aria-hidden="true">→</span></span>
              </button>
              <button type="button" className="card profile-stat-card" onClick={() => setActiveTab("projects")}>
                <span className="hint">Projects</span>
                <strong>{loading ? "—" : projects.length}</strong>
                <span className="profile-section-cta">Manage projects <span aria-hidden="true">→</span></span>
              </button>
              <button type="button" className="card profile-stat-card" onClick={() => setActiveTab("experience")}>
                <span className="hint">Experience</span>
                <strong>{loading ? "—" : experiences.length}</strong>
                <span className="profile-section-cta">Manage experience <span aria-hidden="true">→</span></span>
              </button>
            </div>

            <div className="profile-overview-grid">
              <section className="card">
                <div className="profile-card-head-row">
                  <h2>Academic Summary</h2>
                  <button type="button" className="btn-secondary btn-sm" onClick={() => setActiveTab("academic")}>
                    Edit
                  </button>
                </div>
                <dl className="profile-dl">
                  <div>
                    <dt>College / University</dt>
                    <dd>{profile.college_name || "Not added yet"}</dd>
                  </div>
                  <div>
                    <dt>Department &amp; Section</dt>
                    <dd>
                      {profile.dept
                        ? `${profile.dept}${profile.sec ? ` (Section ${profile.sec})` : ""}`
                        : "Not added yet"}
                    </dd>
                  </div>
                  <div>
                    <dt>SPRN Number</dt>
                    <dd>{profile.sprn_number || "Not added yet"}</dd>
                  </div>
                  <div>
                    <dt>Year / Graduation</dt>
                    <dd>
                      {profile.year || "Not set"}
                      {profile.graduation_year ? ` · Class of ${profile.graduation_year}` : ""}
                    </dd>
                  </div>
                </dl>
              </section>

              <section className="card">
                <div className="profile-card-head-row">
                  <h2>Career Objective &amp; Target</h2>
                  <button type="button" className="btn-secondary btn-sm" onClick={() => setActiveTab("career")}>
                    Edit
                  </button>
                </div>
                <p className="subtitle" style={{ marginTop: "0.4rem" }}>
                  {profile.target_job_role
                    ? `Targeting: ${profile.target_job_role}${profile.employment_type ? ` (${profile.employment_type})` : ""}`
                    : "No target job role set yet."}
                </p>
                {profile.preferred_location && (
                  <p className="hint" style={{ marginTop: "0.25rem" }}>
                    Preferred location: {profile.preferred_location}
                    {profile.preferred_industry ? ` · Industry: ${profile.preferred_industry}` : ""}
                  </p>
                )}
                <p className="profile-item-desc" style={{ marginTop: "0.65rem" }}>
                  {profile.career_objective ||
                    "Add a short career objective describing your goals, strengths, and target roles."}
                </p>
                {summarySocialLinks.length > 0 && (
                  <div className="profile-hero-links" style={{ marginTop: "0.85rem" }}>
                    {summarySocialLinks.map((link) => (
                      <a
                        key={link.label}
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
            </div>
          </div>
        )}

        {activeTab === "personal" && (
          <PersonalInformationForm
            profile={profile}
            email={profile.email || user?.email || ""}
            saving={savingProfile}
            onSave={handleSaveProfilePatch}
          />
        )}

        {activeTab === "academic" && (
          <AcademicInformationForm
            profile={profile}
            saving={savingProfile}
            onSave={handleSaveProfilePatch}
          />
        )}

        {activeTab === "social" && (
          <SocialProfilesForm
            socialLinks={socialLinks}
            saving={savingSocial}
            onSave={handleSaveSocial}
          />
        )}

        {activeTab === "skills" && (
          <SkillsManager
            skills={skills}
            onAdd={handleAddSkill}
            onDelete={handleDeleteSkill}
          />
        )}

        {activeTab === "certifications" && (
          <CertificationManager
            certifications={certifications}
            onCreate={handleCreateCert}
            onUpdate={handleUpdateCert}
            onDelete={handleDeleteCert}
          />
        )}

        {activeTab === "projects" && (
          <ProjectManager
            projects={projects}
            onCreate={handleCreateProject}
            onUpdate={handleUpdateProject}
            onDelete={handleDeleteProject}
          />
        )}

        {activeTab === "experience" && (
          <ExperienceManager
            experiences={experiences}
            onCreate={handleCreateExp}
            onUpdate={handleUpdateExp}
            onDelete={handleDeleteExp}
          />
        )}

        {activeTab === "career" && (
          <CareerPreferencesForm
            profile={profile}
            saving={savingProfile}
            onSave={handleSaveProfilePatch}
          />
        )}
        </div>
      </div>
    </AppShell>
  );
}
