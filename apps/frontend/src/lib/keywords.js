/**
 * Turns the stored missing_keywords value into plain strings. The backend may store strings or objects
 * with a `keyword` field. Blank and non-text entries are dropped.
 */
export function keywordNames(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((k) => (typeof k === "string" ? k : k?.keyword))
    .filter((k) => typeof k === "string" && k.trim() !== "")
    .map((k) => k.trim());
}
