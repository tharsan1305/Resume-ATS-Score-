import { useState } from "react";
import { useAuth } from "../context/AuthContext.jsx";
import { apiRequest, formatDate, friendlyError } from "../lib/api.js";

const CATEGORIES = [
  { key: "keywords", label: "Keywords & Skills", max: 50 },
  { key: "experience_and_projects", label: "Experience & Projects", max: 25 },
  { key: "sections", label: "Required Sections", max: 15 },
  { key: "wording_and_formatting", label: "Wording & Formatting", max: 10 },
];

function asStrings(list) {
  return Array.isArray(list) ? list.map((item) => String(item)) : [];
}

/** Items in `after` that are not in `before` (added) and the reverse (removed). */
function diffLists(before, after) {
  const beforeSet = new Set(asStrings(before));
  const afterSet = new Set(asStrings(after));
  return {
    added: [...afterSet].filter((item) => !beforeSet.has(item)),
    removed: [...beforeSet].filter((item) => !afterSet.has(item)),
  };
}

function formatChange(value) {
  if (typeof value !== "number") return "—";
  if (value > 0) return `+${value}`;
  if (value < 0) return `${value}`;
  return "0";
}

function ListBlock({ title, items, emptyText }) {
  return (
    <div className="compare-list">
      <h4>{title}</h4>
      {items.length === 0 ? (
        <p className="hint">{emptyText}</p>
      ) : (
        <div className="tag-list">
          {items.map((item) => (
            <span className="tag" key={item}>
              {item}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Compares two saved checks side by side. Both results come from the saved analysis records,
 * so the comparison shows exactly what was stored, not a new score.
 */
export default function CompareChecks({ checks }) {
  const { token } = useAuth();
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pair, setPair] = useState(null); // [olderDetail, newerDetail]

  const toggle = (id) => {
    setPair(null);
    setError("");
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id]; // keep the two most recent picks
      return [...prev, id];
    });
  };

  const compare = async () => {
    setBusy(true);
    setError("");
    try {
      const responses = await Promise.all(
        selected.map((id) => apiRequest(`/api/analyses/${encodeURIComponent(id)}`, { token }))
      );
      const failed = responses.find((r) => !r.ok);
      if (failed) {
        setError(friendlyError(failed.data?.error, "Could not load one of the checks to compare."));
        return;
      }
      const details = responses.map((r) => r.data);
      details.sort((x, y) => String(x.created_at || "").localeCompare(String(y.created_at || "")));
      setPair(details);
    } catch (err) {
      setError(friendlyError(err?.message, "Could not reach the server."));
    } finally {
      setBusy(false);
    }
  };

  if (checks.length < 2) return null;

  const [older, newer] = pair || [];
  const scoreChange =
    older && newer && typeof older.score === "number" && typeof newer.score === "number"
      ? newer.score - older.score
      : null;
  const keywordChanges = pair ? diffLists(older.matched_keywords, newer.matched_keywords) : null;
  const missingChanges = pair ? diffLists(older.missing_keywords, newer.missing_keywords) : null;

  return (
    <section className="card" style={{ marginTop: "1.25rem" }}>
      <div className="section-head">
        <h2>Compare Checks</h2>
        <span className="status-badge badge-indigo">Pick two checks</span>
      </div>

      <div className="checks-list">
        {checks.map((item) => {
          const isSelected = selected.includes(item.id);
          return (
            <label className="check-row" key={item.id} style={{ cursor: "pointer" }}>
              <div className="check-info">
                <span className="check-title">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggle(item.id)}
                    aria-label={`Select ${item.job_title || "Untitled Job"} to compare`}
                    style={{ marginRight: "0.5rem" }}
                  />
                  {item.job_title || "Untitled Job"}
                </span>
                <span className="check-meta">
                  {item.file_name || "Pasted resume"}
                  {item.created_at ? ` • ${formatDate(item.created_at)}` : ""}
                </span>
              </div>
              <div className="check-right">
                <span className="check-score">
                  {typeof item.score === "number" ? `${item.score} / 100` : "Not scored yet"}
                </span>
              </div>
            </label>
          );
        })}
      </div>

      <div className="actions" style={{ marginTop: "0.75rem" }}>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={selected.length !== 2 || busy}
          onClick={compare}
        >
          {busy ? "Comparing..." : `Compare selected (${selected.length}/2)`}
        </button>
        {selected.length === 1 && <span className="hint">Select one more check.</span>}
      </div>

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginTop: "0.75rem" }}>
          {error}
        </div>
      )}

      {pair && (
        <div style={{ marginTop: "1rem" }}>
          <p className="hint">
            Older: <strong>{older.job_title || "Untitled Job"}</strong> ({formatDate(older.created_at)}) &nbsp;vs&nbsp;
            Newer: <strong>{newer.job_title || "Untitled Job"}</strong> ({formatDate(newer.created_at)})
          </p>

          <div className="profile-grid" style={{ margin: "0.75rem 0" }}>
            <div className="metric-box">
              <span className="metric-label">Older score</span>
              <span className="stat-value">{typeof older.score === "number" ? older.score : "—"}</span>
            </div>
            <div className="metric-box">
              <span className="metric-label">Newer score</span>
              <span className="stat-value">{typeof newer.score === "number" ? newer.score : "—"}</span>
            </div>
            <div className="metric-box">
              <span className="metric-label">Change</span>
              <span className="stat-value">{formatChange(scoreChange)}</span>
            </div>
          </div>

          <div className="table-scroll">
            <table className="evidence-table">
              <thead>
                <tr>
                  <th scope="col">Category</th>
                  <th scope="col">Older</th>
                  <th scope="col">Newer</th>
                  <th scope="col">Change</th>
                </tr>
              </thead>
              <tbody>
                {CATEGORIES.map((cat) => {
                  const a = older.breakdown?.[cat.key];
                  const b = newer.breakdown?.[cat.key];
                  const change = typeof a === "number" && typeof b === "number" ? b - a : null;
                  return (
                    <tr key={cat.key}>
                      <td>{cat.label}</td>
                      <td>
                        {typeof a === "number" ? a : "—"} / {cat.max}
                      </td>
                      <td>
                        {typeof b === "number" ? b : "—"} / {cat.max}
                      </td>
                      <td>{formatChange(change)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="input-grid" style={{ marginTop: "1rem" }}>
            <ListBlock
              title="Newly matched keywords"
              items={keywordChanges.added}
              emptyText="No new keywords matched."
            />
            <ListBlock
              title="No longer matched"
              items={keywordChanges.removed}
              emptyText="No keywords lost."
            />
            <ListBlock
              title="Newly missing keywords"
              items={missingChanges.added}
              emptyText="No new missing keywords."
            />
            <ListBlock
              title="Missing keywords now resolved"
              items={missingChanges.removed}
              emptyText="None resolved yet."
            />
          </div>

          <p className="hint" style={{ marginTop: "0.75rem" }}>
            Both results are the stored checks. The score comes from the deterministic engine, so the same resume and
            job description always give the same score.
          </p>
        </div>
      )}
    </section>
  );
}
