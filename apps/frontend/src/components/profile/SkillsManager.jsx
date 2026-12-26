import { useMemo, useState } from "react";
import { SKILL_CATEGORIES } from "./profileUtils.js";

const QUICK_SUGGESTIONS = {
  "Programming Languages": ["Python", "JavaScript", "TypeScript", "Java", "C++", "Rust"],
  "Frontend Development": ["React", "HTML5", "CSS3", "Tailwind CSS", "Next.js"],
  "Backend Development": ["Node.js", "Express", "Axum", "Django", "Spring Boot", "REST APIs"],
  Databases: ["PostgreSQL", "MySQL", "MongoDB", "Redis", "SQLite"],
  "Cloud Computing": ["AWS", "Azure", "Google Cloud", "S3", "EC2"],
  "AI / Machine Learning": ["PyTorch", "TensorFlow", "Scikit-learn", "LLMs", "NLP"],
  "Data Science": ["Pandas", "NumPy", "SQL", "Matplotlib", "Power BI"],
  Cybersecurity: ["OWASP", "OAuth 2.0", "JWT", "Network Security", "Linux Security"],
  DevOps: ["Docker", "Kubernetes", "CI/CD", "GitHub Actions", "Terraform"],
  "Developer Tools": ["Git", "GitHub", "VS Code", "Postman", "Linux"],
};

export default function SkillsManager({ skills, onAdd, onDelete }) {
  const [skillName, setSkillName] = useState("");
  const [category, setCategory] = useState(SKILL_CATEGORIES[0]);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [error, setError] = useState("");

  const lowerExisting = useMemo(
    () => new Set((skills || []).map((s) => (s.skill_name || "").trim().toLowerCase())),
    [skills]
  );

  const grouped = useMemo(() => {
    const map = new Map();
    for (const cat of SKILL_CATEGORIES) map.set(cat, []);
    for (const skill of skills || []) {
      const cat = map.has(skill.category) ? skill.category : "Developer Tools";
      map.get(cat).push(skill);
    }
    return map;
  }, [skills]);

  const submitSkill = async (nameRaw, catRaw) => {
    setError("");
    const name = nameRaw.trim();
    if (!name) return setError("Please enter a skill name.");
    if (name.length > 80) return setError("Skill name must be 80 characters or fewer.");
    if (lowerExisting.has(name.toLowerCase())) {
      return setError(`"${name}" is already in your skills list.`);
    }

    setSubmitting(true);
    try {
      const res = await onAdd({ skill_name: name, category: catRaw });
      if (res?.error) {
        setError(res.error);
      } else if (nameRaw === skillName) {
        setSkillName("");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    await submitSkill(skillName, category);
  };

  const handleDelete = async (id) => {
    setDeletingId(id);
    try {
      await onDelete(id);
    } finally {
      setDeletingId(null);
    }
  };

  const categorySuggestions = (QUICK_SUGGESTIONS[category] || []).filter(
    (s) => !lowerExisting.has(s.toLowerCase())
  );

  return (
    <section className="card">
      <div className="profile-card-head">
        <h2>Technical Skills</h2>
        <p className="subtitle">
          Add only real skills you can comfortably use or explain in interviews. Duplicate skills are prevented automatically.
        </p>
      </div>

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginTop: "0.75rem" }}>
          {error}
        </div>
      )}

      <form className="stacked-form" onSubmit={handleSubmit}>
        <div className="input-grid">
          <div className="field">
            <label htmlFor="skill-category">Category</label>
            <select
              id="skill-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {SKILL_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="skill-name">Skill Name</label>
            <div className="profile-inline-add">
              <input
                id="skill-name"
                type="text"
                maxLength={80}
                placeholder="e.g., PostgreSQL, React, Docker"
                value={skillName}
                onChange={(e) => setSkillName(e.target.value)}
              />
              <button type="submit" className="btn-primary" disabled={submitting}>
                {submitting ? "Adding..." : "Add Skill"}
              </button>
            </div>
          </div>
        </div>

        {categorySuggestions.length > 0 && (
          <div className="profile-suggestions-row">
            <span className="hint">Quick-add (click only if you know it):</span>
            <div className="profile-chip-list">
              {categorySuggestions.map((sug) => (
                <button
                  key={sug}
                  type="button"
                  className="profile-suggestion-chip"
                  disabled={submitting}
                  onClick={() => submitSkill(sug, category)}
                >
                  + {sug}
                </button>
              ))}
            </div>
          </div>
        )}
      </form>

      <div className="profile-skills-groups">
        {(skills || []).length === 0 ? (
          <div className="empty-state profile-empty">
            <p className="subtitle">No skills added yet. Choose a category above to start building your skill inventory.</p>
          </div>
        ) : (
          SKILL_CATEGORIES.map((cat) => {
            const list = grouped.get(cat) || [];
            if (list.length === 0) return null;
            return (
              <div key={cat} className="profile-skill-group">
                <div className="profile-skill-group-head">
                  <h3>{cat}</h3>
                  <span className="hint">{list.length}</span>
                </div>
                <div className="profile-chip-list">
                  {list.map((skill) => (
                    <span key={skill.id} className="profile-skill-tag">
                      <span>{skill.skill_name}</span>
                      <button
                        type="button"
                        className="profile-tag-remove"
                        aria-label={`Remove ${skill.skill_name}`}
                        disabled={deletingId === skill.id}
                        onClick={() => handleDelete(skill.id)}
                      >
                        &times;
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
