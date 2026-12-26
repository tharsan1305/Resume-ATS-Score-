export const ACADEMIC_YEARS = [
  "1st Year",
  "2nd Year",
  "3rd Year",
  "4th Year",
  "Postgraduate",
  "Graduated",
];

export const EMPLOYMENT_TYPES = [
  "Internship",
  "Full-time",
  "Part-time",
  "Contract",
  "Freelance",
];

export const SKILL_CATEGORIES = [
  "Programming Languages",
  "Frontend Development",
  "Backend Development",
  "Databases",
  "Cloud Computing",
  "AI / Machine Learning",
  "Data Science",
  "Cybersecurity",
  "DevOps",
  "Developer Tools",
];

export const PROJECT_STATUSES = [
  "Planned",
  "In Progress",
  "Completed",
  "Archived",
];

/**
 * Validates an optional public HTTP/HTTPS URL.
 * Returns { valid: true, url: string } or { valid: false, error: string }.
 */
export function validateOptionalUrl(raw) {
  const trimmed = (raw || "").trim();
  if (!trimmed) return { valid: true, url: "" };
  if (trimmed.length > 300) {
    return { valid: false, error: "URL must be 300 characters or fewer." };
  }
  if (/[\x00-\x1f\x7f\s]/.test(trimmed)) {
    return { valid: false, error: "URL must not contain spaces or control characters." };
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    return { valid: false, error: "Enter a valid URL starting with https:// or http://." };
  }

  const afterScheme = trimmed.replace(/^https?:\/\//i, "");
  const authority = afterScheme.split(/[/?#]/, 1)[0] || "";
  if (!authority || authority.includes("@") || authority.includes("\\")) {
    return { valid: false, error: "Enter a valid public web URL." };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: "Enter a valid URL starting with https:// or http://." };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { valid: false, error: "Only https:// and http:// links are allowed." };
  }
  const host = parsed.hostname;
  if (
    !host ||
    !host.includes(".") ||
    host.startsWith(".") ||
    host.endsWith(".") ||
    host.includes("..")
  ) {
    return { valid: false, error: "Enter a valid public domain URL (for example, https://github.com/username)." };
  }

  return { valid: true, url: parsed.href };
}

/**
 * Returns a safe http(s) URL string for anchor href attributes, or null if invalid.
 */
export function getSafeHref(raw) {
  const res = validateOptionalUrl(raw);
  return res.valid && res.url ? res.url : null;
}

export function getInitials(name, email) {
  const source = (name || "").trim();
  if (source) {
    const parts = source.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return source.slice(0, 2).toUpperCase();
  }
  const e = (email || "S").trim();
  return e.slice(0, 2).toUpperCase();
}
